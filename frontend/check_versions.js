/* eslint-disable @typescript-eslint/no-require-imports */
const nextVer = require('./node_modules/next/package.json').version;
const reactVer = require('./node_modules/react/package.json').version;
const reactDomVer = require('./node_modules/react-dom/package.json').version;
console.log('Next.js version:', nextVer);
console.log('React version:', reactVer);
console.log('React-DOM version:', reactDomVer);