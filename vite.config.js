import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
    base: './',
    define: {
        __APP_VERSION__: JSON.stringify(pkg.version),
        __APP_DESCRIPTION__: JSON.stringify(pkg.description || '')
    },
    server: {
        host: '127.0.0.1',
        port: 5174,
        strictPort: true,
        proxy: {
            // Proxy the official wayback config JSON
            '/wayback-config': {
                target: 'https://s3-us-west-2.amazonaws.com/config.maptiles.arcgis.com',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/wayback-config/, ''),
                secure: false,
            },
            // Proxy tilemap metadata requests
            '/wayback-api': {
                target: 'https://wayback.maptiles.arcgis.com',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/wayback-api/, '/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer'),
                secure: false,
                configure: (proxy, options) => {
                    proxy.on('proxyRes', (proxyRes, req, res) => {
                        if (proxyRes.statusCode >= 400) {
                            proxyRes.statusCode = 204; // Suppress browser console errors
                        }
                    });
                }
            },
            // Proxy tile image requests for byte comparison
            '/wayback-tiles': {
                target: 'https://wayback.maptiles.arcgis.com',
                changeOrigin: true,
                rewrite: (path) => path.replace(/^\/wayback-tiles/, '/arcgis/rest/services/World_Imagery/WMTS/1.0.0/default028mm/MapServer'),
                secure: false,
                configure: (proxy, options) => {
                    proxy.on('proxyRes', (proxyRes, req, res) => {
                        if (proxyRes.statusCode >= 400) {
                            proxyRes.statusCode = 204; // Suppress browser console errors
                        }
                    });
                }
            },
            // Generic proxy for any redirected arcgis services
            '/arcgis': {
                target: 'https://wayback.maptiles.arcgis.com',
                changeOrigin: true,
                secure: false,
            },
        },
    },
});

