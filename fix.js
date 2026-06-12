const fs = require('fs');

// Fix index.html
let html = fs.readFileSync('index.html', 'utf-8');
const lines = html.split('\n');

// Find first instance of </head> and second instance of <body>
let firstHeadEnd = -1;
let secondBodyStart = -1;
let bodyCount = 0;

for(let i=0; i<lines.length; i++) {
    if(lines[i].includes('</head>') && firstHeadEnd === -1) {
        firstHeadEnd = i;
    }
    if(lines[i].includes('<body')) {
        bodyCount++;
        if(bodyCount === 2) {
            secondBodyStart = i;
            break;
        }
    }
}

if(firstHeadEnd !== -1 && secondBodyStart !== -1) {
    const newLines = [
        ...lines.slice(0, firstHeadEnd),
        '</head>',
        ...lines.slice(secondBodyStart)
    ];
    fs.writeFileSync('index.html', newLines.join('\n'));
    console.log('Fixed index.html');
}

// Fix app.js redeclarations
let js = fs.readFileSync('js/app.js', 'utf-8');
const jsLines = js.split('\n');
for(let i=0; i<jsLines.length; i++) {
    if(i > 800) { // Only replace in the legacy section
        if(jsLines[i].includes('const map = L.map')) {
            jsLines[i] = jsLines[i].replace('const map =', 'map =');
        }
        if(jsLines[i].includes('const mapMarkers = {}')) {
            jsLines[i] = jsLines[i].replace('const mapMarkers = {}', '/* mapMarkers already declared */');
        }
        if(jsLines[i].includes('let seasonalChart')) {
            jsLines[i] = jsLines[i].replace('let ', '');
        }
        if(jsLines[i].includes('let regionChart')) {
            jsLines[i] = jsLines[i].replace('let ', '');
        }
        if(jsLines[i].includes('let anomalyChart')) {
            jsLines[i] = jsLines[i].replace('let ', '');
        }
        if(jsLines[i].includes('let trendChart')) {
            jsLines[i] = jsLines[i].replace('let ', '');
        }
        if(jsLines[i].includes('let radarChart')) {
            jsLines[i] = jsLines[i].replace('let ', '');
        }
    }
}
fs.writeFileSync('js/app.js', jsLines.join('\n'));
console.log('Fixed app.js');
