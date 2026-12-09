/** A page's schema.org graph, inlined where crawlers read it. `<` is escaped so copy can never close the tag. */
export function JsonLdScript({ data }: { data: object }) {
  return (
    <script
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }}
      type="application/ld+json"
    />
  );
}
