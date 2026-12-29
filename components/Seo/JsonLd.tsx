/** A page's structured data: one or more schema.org nodes in a single graph */
export const JsonLd = ({ graph }: { graph: Record<string, unknown>[] }) => (
  <script
    type="application/ld+json"
    dangerouslySetInnerHTML={{
      // A "<" in the copy must not be able to close the script
      __html: JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(
        /</g,
        '\\u003c'
      ),
    }}
  />
);
