// Tells the site when a page breaks, so it can be fixed. Sends the error, never the question or saved lists.

let told = false; // one broken page can fail on every click, and the first error says enough

function tell(message, stack) {
  // Browser extensions fail on this page too. A Claude artifact has no server to tell.
  if (told || !stack.includes(location.origin) || globalThis.claude?.use) return;
  told = true;
  // Only the kind of page, such as #swimmer, because the rest of an address can be private.
  const [page] = location.hash.match(/^#[a-z]+/) ?? [''];
  fetch('api/problem', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ message: message.slice(0, 300), stack: stack.slice(0, 2000), page }),
    keepalive: true,
  }).catch(() => { /* offline: there is nobody to tell, and the coach can do nothing about it */ });
}

addEventListener('error', ({ message, filename, lineno, error }) => tell(message, `${filename}:${lineno}\n${error?.stack ?? ''}`));
addEventListener('unhandledrejection', ({ reason }) => tell(String(reason?.message ?? reason), reason?.stack ?? ''));
