import { jsonLd } from '../../../components/seo';
import { Site } from '../../../components/site';

export default function Page() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd('de') }} />
      <Site lang="de" />
    </>
  );
}
