const fs = require('fs');
const path = require('path');

let getIconAssetForRoute = null;

try {
    const iconMod = require('./sanad-icon-assets');
    if (iconMod && typeof iconMod.getIconAssetForRoute === 'function') {
        getIconAssetForRoute = iconMod.getIconAssetForRoute;
    }
} catch (_) {
    try {
        const altMod = require('./icon-asset');
        if (altMod && typeof altMod.getIconAssetForRoute === 'function') {
            getIconAssetForRoute = altMod.getIconAssetForRoute;
        }
    } catch (err) {
        console.warn('Icon asset module not found:', err && err.message ? err.message : err);
    }
}

const MANIFEST_CACHE_TTL_MS = 10 * 1000;
const manifestCache = new Map();

function readManifestCached(manifestPath) {
    const now = Date.now();
    const cached = manifestCache.get(manifestPath);
    if (cached && now < cached.expiresAt) {
        return cached.content;
    }

    let content = null;
    if (fs.existsSync(manifestPath) && fs.statSync(manifestPath).isFile()) {
        content = fs.readFileSync(manifestPath, 'utf8');
    }

    manifestCache.set(manifestPath, {
        content,
        expiresAt: now + MANIFEST_CACHE_TTL_MS
    });
    return content;
}

function guessMimeType(filePath) {
    const ext = path.extname(filePath || '').toLowerCase();
    if (ext === '.svg') return 'image/svg+xml; charset=utf-8';
    if (ext === '.png') return 'image/png';
    if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
    if (ext === '.webp') return 'image/webp';
    if (ext === '.ico') return 'image/x-icon';
    return 'application/octet-stream';
}

function tryReadLocalIconFile(rootDir, cleanPath) {
    const rel = cleanPath.replace(/^\/+/, '');
    const candidates = [
        path.join(rootDir, rel),
        path.join(rootDir, 'icons', path.basename(rel))
    ];

    for (const candidate of candidates) {
        const resolved = path.resolve(candidate);
        if (!resolved.startsWith(path.resolve(rootDir))) continue;
        if (fs.existsSync(resolved) && fs.statSync(resolved).isFile()) {
            return {
                buffer: fs.readFileSync(resolved),
                mimeType: guessMimeType(resolved)
            };
        }
    }
    return null;
}

function registerIconRoutes(app, options = {}) {
    if (!app || typeof app.get !== 'function') return;

    const rootDir = options.rootDir || __dirname;
    const manifestPath = options.manifestPath || path.join(rootDir, 'manifest.webmanifest');
    const fallbackManifestPath = path.join(rootDir, 'manifest.json');

    const iconRoutes = [
        '/icon.svg',
        '/icon-32.png',
        '/icon-192.png',
        '/icon-512.png',
        '/apple-touch-icon.png',
        '/favicon.ico',
        '/icons/sanad-icon.svg',
        '/icons/icon-32.png',
        '/icons/icon-192.png',
        '/icons/icon-512.png'
    ];

    app.get(iconRoutes, (req, res) => {
        try {
            const cleanPath = req.path || ((req.url || '').split('?')[0]);
            const localFile = tryReadLocalIconFile(rootDir, cleanPath);
            if (localFile && localFile.buffer) {
                res.setHeader('Content-Type', localFile.mimeType);
                res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
                return res.status(200).send(localFile.buffer);
            }

            if (typeof getIconAssetForRoute === 'function') {
                const routeKey = (cleanPath === '/apple-touch-icon.png' || cleanPath === '/favicon.ico')
                    ? '/icon-192.png'
                    : cleanPath.replace(/^\/icons/, '');
                const asset = getIconAssetForRoute(routeKey) || getIconAssetForRoute(cleanPath);
                if (asset && asset.buffer) {
                    res.setHeader('Content-Type', asset.mimeType || guessMimeType(cleanPath));
                    res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
                    return res.status(200).send(asset.buffer);
                }
            }

            return res.status(404).json({ error: 'Icon asset not found', path: cleanPath });
        } catch (err) {
            return res.status(500).json({ error: 'Failed to load icon asset' });
        }
    });

    app.get(['/manifest.webmanifest', '/manifest.json'], (req, res) => {
        try {
            const content = readManifestCached(manifestPath) || readManifestCached(fallbackManifestPath);
            if (content !== null) {
                res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
                res.setHeader('Cache-Control', 'public, max-age=300, must-revalidate');
                return res.status(200).send(content);
            }
            return res.status(404).json({ error: 'Manifest not found' });
        } catch (err) {
            return res.status(500).json({ error: 'Failed to load manifest' });
        }
    });
}

module.exports = {
    registerIconRoutes
};
