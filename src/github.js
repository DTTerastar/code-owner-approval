// The few GitHub App REST calls the Worker needs, using only fetch and WebCrypto.

const API = 'https://api.github.com';
const encoder = new TextEncoder();
const base64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Whether X-Hub-Signature-256 is the HMAC of the raw body. */
export async function verifySignature(secret, body, header) {
	const hex = /^sha256=([0-9a-f]{64})$/.exec(header ?? '')?.[1];
	if (!secret || !hex) return false;
	const key = await crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['verify']);
	const signature = Uint8Array.from(hex.match(/../g), (b) => parseInt(b, 16));
	return crypto.subtle.verify('HMAC', key, signature, encoder.encode(body));
}

/** A short-lived RS256 JWT identifying the App. The key must be PKCS#8 ("BEGIN PRIVATE KEY"). */
export async function appJwt(appId, pem, now = Math.floor(Date.now() / 1000)) {
	const der = Uint8Array.from(atob(pem.replace(/-----[^-]+-----|\s/g, '')), (c) => c.charCodeAt(0));
	const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
	const part = (o) => base64url(encoder.encode(JSON.stringify(o)));
	const unsigned = `${part({ alg: 'RS256', typ: 'JWT' })}.${part({ iat: now - 60, exp: now + 540, iss: String(appId) })}`;
	return `${unsigned}.${base64url(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, encoder.encode(unsigned)))}`;
}

/** A client for one token: request(method, path, body) resolves to the parsed response. */
export function client(token, fetcher = fetch) {
	return async (method, path, body) => {
		const res = await fetcher(`${API}${path}`, {
			method,
			headers: {
				authorization: `Bearer ${token}`,
				accept: 'application/vnd.github+json',
				'user-agent': 'code-owner-approval',
				'x-github-api-version': '2022-11-28'
			},
			body: body && JSON.stringify(body)
		});
		if (!res.ok) throw Object.assign(new Error(`${method} ${path}: ${res.status} ${await res.text()}`), { status: res.status });
		return res.json();
	};
}
