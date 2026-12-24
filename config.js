// Onde fica o servidor. No GitHub Pages a tela conversa com a Cloudflare; fora dele, os dois estão no mesmo endereço.
export const API = location.hostname.endsWith(".github.io") ? "https://financ.andre-munhos-souza.workers.dev" : "";
