import { Document } from '../../components/document';
import { metadataFor } from '../../components/seo';
import '../globals.css';

export { viewport } from '../../components/seo';
export const metadata = metadataFor('en');

export default function Layout({ children }: { children: React.ReactNode }) {
  return <Document lang="en">{children}</Document>;
}
