//! Who a request comes from and what they may do: passwords, tokens, second factors, passkeys,
//! authorization, rate limits and outbound-request safety.

pub mod auth;
pub mod authz;
pub mod client_ip;
pub mod policy;
pub mod ratelimit;
pub mod ssrf;
pub mod totp;
pub mod webauthn;

/// Sends every `x-saman-*` header under its old `x-work-*` name as well, so receivers that were set up
/// before the rename keep verifying signatures.
pub fn with_old_header_names(mut headers: Vec<(String, String)>) -> Vec<(String, String)> {
    let old: Vec<(String, String)> = headers
        .iter()
        .filter_map(|(n, v)| Some((format!("x-work-{}", n.strip_prefix("x-saman-")?), v.clone())))
        .collect();
    headers.extend(old);
    headers
}
