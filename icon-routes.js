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
let cachedManifestContent = null;
let cachedManifestPath = '';
let cachedManifestExpiresAt = 0;

function readManifestCached(manifestPath) {
    const now = Date.now();
    if (
        cachedManifestContent !== null &&
        cachedManifestPath === manifestPath &&
        now < cachedManifestExpiresAt
    ) {
        return cachedManifestContent;
    }

    if (fs.existsSync(manifestPath) && fs.statSync(manifestPath).isFile()) {
        cachedManifestContent = fs.readFileSync(manifestPath, 'utf8');
        cachedManifestPath = manifestPath;
        cachedManifestExpiresAt = now + MANIFEST_CACHE_TTL_MS;
        return cachedManifestContent;
    }

    cachedManifestContent = null;
    cachedManifestPath = manifestPath;
    cachedManifestExpiresAt = now + MANIFEST_CACHE_TTL_MS;
    return null;
}

function registerIconRoutes(app, options = {}) {
    if (!app || typeof app.get !== 'function') return;

    const manifestPath = options.manifestPath || path.join(__dirname, 'manifest.webmanifest');
    const iconRoutes = ['/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/favicon.ico'];

    app.get(iconRoutes, (req, res) => {
        try {
            if (typeof getIconAssetForRoute !== 'function') {
                return res.status(404).json({ error: 'Icon asset resolver not available' });
            }

            const cleanPath = req.path || ((req.url || '').split('?')[0]);
            const routeKey = (cleanPath === '/apple-touch-icon.png' || cleanPath === '/favicon.ico')
                ? '/icon-192.png'
                : cleanPath;

            const asset = getIconAssetForRoute(routeKey);
            if (!asset || !asset.buffer) {
                return res.status(404).json({ error: 'Icon asset not found' });
            }

            res.setHeader('Content-Type', asset.mimeType || 'image/png');
            res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
            return res.status(200).send(asset.buffer);
        } catch (err) {
            return res.status(500).json({ error: 'Failed to load icon asset' });
        }
    });

    app.get(['/manifest.webmanifest', '/manifest.json'], (req, res) => {
        try {
            const content = readManifestCached(manifestPath);
            if (content !== null) {
                res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
                res.setHeader('Cache-Control', 'public, max-age=3600, must-revalidate');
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
