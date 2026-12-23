const mapsUrl = 'https://maps.app.goo.gl/CcyssqvCM8yX9dQTA';

export function withFooterAddressLink(html: string) {
  // Each retained page contains the same Company Info footer widget.
  return html.replace(
    /(<h4\b[^>]*>Company Info<\/h4>\s*<div class="textwidget"><p>)(336 North Main Street,<br>\s*Canandaigua, NY 14424)(<\/p>)/,
    (_, start: string, address: string, end: string) =>
      `${start}<a href="${mapsUrl}" target="_blank" rel="noopener noreferrer" style="text-decoration:underline">${address}</a>${end}`,
  );
}
