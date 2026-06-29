const express = require('express');
const cors = require('cors');
const axios = require('axios');
const path = require('path');
const os = require('os');

const app = express();
const PORT = process.env.PORT || 3080;

// Helper to get the local network IP address
function getLocalIpAddress() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name]) {
      if (iface.family === 'IPv4' && !iface.internal) {
        return iface.address;
      }
    }
  }
  return 'localhost';
}

// Enable CORS for all routes
app.use(cors());

// Serve static files from the public directory
app.use(express.static(path.join(__dirname, 'public')));

// Helper to extract .m3u8 from a webpage (including nested iframes)
async function extractM3U8(url, headers = {}, depth = 0) {
  if (depth > 2) return null;
  try {
    const response = await axios.get(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        ...headers
      },
      timeout: 6000
    });
    
    const html = response.data;
    if (typeof html !== 'string') return null;

    // 1. Try to find direct m3u8 link (e.g. source, file, URL)
    const m3u8Match = html.match(/(https?:\/\/[^'"\s\?]+?\.m3u8[^'"\s]*)/i);
    if (m3u8Match) {
      return m3u8Match[1];
    }

    // 2. Try to find iframe src
    const iframeMatch = html.match(/<iframe[^>]+src="([^"]+)"/i);
    if (iframeMatch) {
      let iframeUrl = iframeMatch[1];
      if (iframeUrl.startsWith('//')) {
        iframeUrl = 'https:' + iframeUrl;
      } else if (iframeUrl.startsWith('/')) {
        const parsedUrl = new URL(url);
        iframeUrl = parsedUrl.origin + iframeUrl;
      }
      return await extractM3U8(iframeUrl, headers, depth + 1);
    }
  } catch (e) {
    console.error(`[Stream Resolver] Extraction failed at depth ${depth} for ${url}:`, e.message);
  }
  return null;
}

// CORS Proxy Endpoint
app.get('/proxy', async (req, res) => {
  let targetUrl = req.query.url;
  
  if (!targetUrl) {
    return res.status(400).send('Missing "url" query parameter.');
  }

  // Parse custom headers if passed in the query
  let customHeaders = {};
  if (req.query.headers) {
    try {
      customHeaders = JSON.parse(decodeURIComponent(req.query.headers));
    } catch (e) {
      console.error('Error parsing custom headers:', e.message);
    }
  }

  const defaultHeaders = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Referer': targetUrl
  };

  const requestHeaders = { ...defaultHeaders, ...customHeaders };

  // If the target URL is a webpage, try to extract the real m3u8 stream
  if (targetUrl.includes('durbinlive') || targetUrl.includes('/watch/')) {
    const extractedUrl = await extractM3U8(targetUrl, requestHeaders);
    if (extractedUrl) {
      console.log(`[Stream Resolver] Extracted stream URL: ${extractedUrl} from ${targetUrl}`);
      targetUrl = extractedUrl;
    } else {
      console.warn(`[Stream Resolver] Failed to extract stream from webpage: ${targetUrl}`);
    }
  }

  try {
    // Determine if the request is for an M3U8 playlist or a TS segment
    const isM3U8 = targetUrl.split('?')[0].endsWith('.m3u8') || req.headers['accept']?.includes('mpegurl');

    if (isM3U8) {
      // Fetch M3U8 as text so we can parse and rewrite it
      const response = await axios({
        method: 'get',
        url: targetUrl,
        responseType: 'text',
        headers: requestHeaders,
        timeout: 10000
      });

      let content = response.data;
      
      // Parse and rewrite relative URLs to absolute URLs routed through our proxy
      const lines = content.split('\n');
      const rewrittenLines = lines.map(line => {
        const trimmed = line.trim();
        if (!trimmed) return '';

        if (trimmed.startsWith('#')) {
          // Resolve relative URIs inside tags, e.g., #EXT-X-KEY:METHOD=AES-128,URI="key.key"
          if (trimmed.includes('URI="')) {
            return trimmed.replace(/URI="([^"]+)"/g, (match, uri) => {
              try {
                const absoluteUri = uri.startsWith('http') ? uri : new URL(uri, targetUrl).href;
                let proxyUrl = `/proxy?url=${encodeURIComponent(absoluteUri)}`;
                if (req.query.headers) {
                  proxyUrl += `&headers=${encodeURIComponent(req.query.headers)}`;
                }
                return `URI="${proxyUrl}"`;
              } catch (e) {
                return match;
              }
            });
          }
          return trimmed;
        }

        // It is a stream URL or segment path
        try {
          const absoluteUrl = trimmed.startsWith('http') ? trimmed : new URL(trimmed, targetUrl).href;
          let proxyUrl = `/proxy?url=${encodeURIComponent(absoluteUrl)}`;
          if (req.query.headers) {
            proxyUrl += `&headers=${encodeURIComponent(req.query.headers)}`;
          }
          return proxyUrl;
        } catch (e) {
          return trimmed;
        }
      });

      res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
      res.setHeader('Access-Control-Allow-Origin', '*');
      return res.send(rewrittenLines.join('\n'));
    } else {
      // For TS segments or other binary data, pipe the stream directly
      const response = await axios({
        method: 'get',
        url: targetUrl,
        responseType: 'stream',
        headers: requestHeaders,
        timeout: 15000
      });

      // Forward headers
      if (response.headers['content-type']) {
        res.setHeader('Content-Type', response.headers['content-type']);
      }
      if (response.headers['content-length']) {
        res.setHeader('Content-Length', response.headers['content-length']);
      }
      res.setHeader('Access-Control-Allow-Origin', '*');

      response.data.pipe(res);
    }
  } catch (error) {
    console.error(`Proxy error for ${targetUrl}:`, error.message);
    res.status(500).send(`Proxy error: ${error.message}`);
  }
});

// Start Server
app.listen(PORT, '0.0.0.0', () => {
  const localIp = getLocalIpAddress();
  console.log(`=======================================================`);
  console.log(`  Dhaka Boat Club IPTV Server is running on:`);
  console.log(`  - Local:   http://localhost:${PORT}`);
  console.log(`  - Network: http://${localIp}:${PORT}`);
  console.log(`=======================================================`);
});
