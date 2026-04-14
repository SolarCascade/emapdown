const https = require('https');

https.get('https://unpkg.com/@esri/wayback-core@1.0.10/dist/wayback-core.js', (res) => {
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => {
        const urls = data.match(/https?:\/\/[^\s\'\"\}]+/g);
        if (urls) {
            const unique = [...new Set(urls)].filter(u => u.includes('arcgis'));
            console.log(unique.join('\n'));
        } else {
            console.log("No URLs found");
        }
    });
}).on('error', err => console.error(err));
