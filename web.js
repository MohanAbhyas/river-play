// Browser release has no recording or local companion endpoints.
const companion=false
const safeText=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
function recordings(){page(3)}
