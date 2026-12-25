# NixOS module for saman, without Docker. PostgreSQL, the backend and the frontend run as systemd services.
#
#   # configuration.nix
#   imports = [ /path/to/module.nix ];
#   services.saman = {
#     enable = true;
#     frontendUrl = "https://saman.example.com";
#     domain = "saman.example.com";                 # optional: Caddy gets the certificate
#     bundle = { version = "0.4.1"; hash = "sha256-..."; };
#     environmentFile = "/var/lib/saman/secrets.env";  # not in the Nix store, see below
#   };
#
# The environment file holds the secrets, one KEY=value per line:
#   SAMAN_JWT_SECRET=...       openssl rand -base64 48
#   SAMAN_ENCRYPTION_KEY=...   openssl rand -base64 32   (optional: two-factor authentication, Slack)
#   chmod 600, owned by root. The database needs no password: the backend uses the local socket as user `saman`.
#
# The hash of a release bundle:  nix-prefetch-url --type sha256 <url> | xargs nix hash to-sri --type sha256
# (the url is https://github.com/usesaman/backend/releases/download/v<version>/work-<version>-linux-<x64|arm64>.tar.gz)
{ config, lib, pkgs, ... }:

let
  cfg = config.services.saman;
  arch = if pkgs.stdenv.hostPlatform.isAarch64 then "arm64" else "x64";

  # The release bundle was built against a normal glibc Linux; autoPatchelf points it at the Nix store.
  bundlePackage = pkgs.stdenv.mkDerivation {
    pname = "saman";
    version = cfg.bundle.version;
    src = pkgs.fetchurl {
      url = "https://github.com/usesaman/backend/releases/download/v${cfg.bundle.version}/saman-${cfg.bundle.version}-linux-${arch}.tar.gz";
      hash = cfg.bundle.hash;
    };
    nativeBuildInputs = [ pkgs.autoPatchelfHook ];
    buildInputs = [ pkgs.stdenv.cc.cc.lib pkgs.zlib pkgs.openssl ];
    # sharp (image resizing) brings its own libvips; the musl variants in the bundle are not used.
    autoPatchelfIgnoreMissingDeps = true;
    dontBuild = true;
    installPhase = ''
      mkdir -p $out
      cp -r bin frontend VERSION env.example $out/
    '';
  };
in
{
  options.services.saman = {
    enable = lib.mkEnableOption "saman, the issue tracker and wiki";

    package = lib.mkOption {
      type = lib.types.package;
      default = bundlePackage;
      defaultText = "the release bundle selected by `bundle`";
      description = "A package with bin/saman-backend and frontend/apps/frontend/server.js.";
    };

    bundle = {
      version = lib.mkOption { type = lib.types.str; example = "0.4.1"; description = "Release to install."; };
      hash = lib.mkOption { type = lib.types.str; example = "sha256-AAAA..."; description = "SRI hash of the release bundle for this system."; };
    };

    frontendUrl = lib.mkOption {
      type = lib.types.str;
      example = "https://saman.example.com";
      description = "The address people type in the browser, including the scheme (SAMAN_FRONTEND_URL).";
    };

    domain = lib.mkOption {
      type = lib.types.nullOr lib.types.str;
      default = null;
      description = "If set, Caddy serves this domain over https and proxies to the frontend.";
    };

    environmentFile = lib.mkOption {
      type = lib.types.path;
      description = "File with SAMAN_JWT_SECRET and further secrets (see the top of this module). Read by systemd as root.";
    };

    settings = lib.mkOption {
      type = lib.types.attrsOf lib.types.str;
      default = { };
      example = { SAMAN_REGISTRATION_ENABLED = "false"; SAMAN_SMTP_HOST = "smtp.example.com"; };
      description = "More SAMAN_* variables, see the configuration reference. Secrets belong into environmentFile.";
    };

    nodePackage = lib.mkOption {
      type = lib.types.package;
      default = pkgs.nodejs_24;
      defaultText = "pkgs.nodejs_24";
      description = "Node.js that runs the frontend (24 or newer).";
    };

    dataDir = lib.mkOption { type = lib.types.path; default = "/var/lib/saman"; description = "Uploads and backups."; };
  };

  config = lib.mkIf cfg.enable {
    users.users.saman = { isSystemUser = true; group = "saman"; home = cfg.dataDir; };
    users.groups.saman = { };

    # citext (the only extension saman needs) is a trusted extension: the database owner may create it.
    services.postgresql = {
      enable = true;
      ensureDatabases = [ "saman" ];
      ensureUsers = [{ name = "saman"; ensureDBOwnership = true; }];
    };

    systemd.tmpfiles.rules = [
      "d ${cfg.dataDir} 0750 saman saman -"
      "d ${cfg.dataDir}/uploads 0750 saman saman -"
      "d ${cfg.dataDir}/backups 0750 saman saman -"
    ];

    systemd.services.saman-backend = {
      description = "saman backend (API)";
      wantedBy = [ "multi-user.target" ];
      after = [ "postgresql.service" "network-online.target" ];
      requires = [ "postgresql.service" ];
      wants = [ "network-online.target" ];
      environment = {
        # Local socket, peer authentication as the system user `saman`: no password to keep.
        SAMAN_DATABASE_URL = "postgres://saman@localhost/work?host=/run/postgresql";
        SAMAN_FRONTEND_URL = cfg.frontendUrl;
        SAMAN_BIND_ADDR = "127.0.0.1:3001";
        SAMAN_UPLOAD_DIR = "${cfg.dataDir}/uploads";
        SAMAN_BACKUP_DIR = "${cfg.dataDir}/backups";
        SAMAN_TRUSTED_PROXY_HOPS = "1";
        SAMAN_VERSION = cfg.bundle.version;
      } // cfg.settings;
      serviceConfig = {
        User = "saman";
        Group = "saman";
        EnvironmentFile = cfg.environmentFile;
        ExecStart = "${cfg.package}/bin/saman-backend";
        Restart = "always";
        RestartSec = 3;
        NoNewPrivileges = true;
        ProtectSystem = "strict";
        ProtectHome = true;
        PrivateTmp = true;
        ReadWritePaths = [ cfg.dataDir ];
      };
    };

    systemd.services.saman-frontend = {
      description = "saman frontend (web app)";
      wantedBy = [ "multi-user.target" ];
      after = [ "saman-backend.service" ];
      wants = [ "saman-backend.service" ];
      environment = {
        PORT = "3000";
        HOSTNAME = "127.0.0.1";
        BACKEND_URL = "http://127.0.0.1:3001";
        NODE_ENV = "production";
        NEXT_TELEMETRY_DISABLED = "1";
        SAMAN_VERSION = cfg.bundle.version;
      };
      serviceConfig = {
        User = "saman";
        Group = "saman";
        # The store is read-only; Next writes its image cache below the app, so work from a copy of the folder.
        StateDirectory = "saman-frontend";
        WorkingDirectory = "/var/lib/saman-frontend";
        ExecStartPre = "${pkgs.writeShellScript "saman-frontend-prepare" ''
          set -eu
          rm -rf /var/lib/saman-frontend/app
          cp -r --no-preserve=mode ${cfg.package}/frontend /var/lib/saman-frontend/app
        ''}";
        ExecStart = "${pkgs.writeShellScript "saman-frontend-start" ''
          cd /var/lib/saman-frontend/app
          exec ${cfg.nodePackage}/bin/node apps/frontend/server.js
        ''}";
        Restart = "always";
        RestartSec = 3;
        NoNewPrivileges = true;
        ProtectSystem = "strict";
        ProtectHome = true;
        PrivateTmp = true;
      };
    };

    services.caddy = lib.mkIf (cfg.domain != null) {
      enable = true;
      virtualHosts.${cfg.domain}.extraConfig = "reverse_proxy 127.0.0.1:3000";
    };
    networking.firewall.allowedTCPPorts = lib.mkIf (cfg.domain != null) [ 80 443 ];
  };
}
