import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// scripts/ is inside client/, so ROOT is one level up
const ROOT_DIR = path.resolve(__dirname, '..');
// Project structure: code is directly under client/ or in subfolders like components/
const TARGET_DIR = ROOT_DIR; 
const INDEX_CSS = path.join(ROOT_DIR, 'index.css');
const IGNORE_DIRS = ['node_modules', 'dist', 'build', '.git', 'public', 'scripts', '.vscode'];

let errors = [];
let checkedFiles = 0;

console.log('🔍 Starting font configuration verification...');

// 1. Check Global CSS
try {
  if (fs.existsSync(INDEX_CSS)) {
    const cssContent = fs.readFileSync(INDEX_CSS, 'utf8');
    
    // Check for @theme
    if (!cssContent.includes('@theme')) {
      errors.push('❌ Global CSS: Missing @theme configuration in index.css');
    }
    
    // Check for --font-sans definition
    if (!cssContent.includes('--font-sans')) {
      errors.push('❌ Global CSS: Missing --font-sans definition');
    }
    
    // Check for global application
    // We look for "html" block containing "font-family"
    const htmlBlockRegex = /html\s*{[^}]*font-family:\s*var\(--font-sans\)[^}]*}/s;
    if (!htmlBlockRegex.test(cssContent)) {
      errors.push('❌ Global CSS: Missing global font application (html { font-family: var(--font-sans) })');
    } else {
      console.log('✅ Global CSS: Font configured and applied correctly.');
    }
  } else {
    errors.push(`❌ Global CSS: index.css not found at ${INDEX_CSS}`);
  }
} catch (e) {
  errors.push(`❌ Global CSS: Could not read index.css: ${e.message}`);
}

// 2. Scan Components for Local Overrides
function scanDirectory(dir) {
  if (!fs.existsSync(dir)) return;
  
  const files = fs.readdirSync(dir);

  for (const file of files) {
    // Skip ignored directories
    if (IGNORE_DIRS.includes(file)) continue;

    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);

    if (stat.isDirectory()) {
      scanDirectory(fullPath);
    } else if (/\.(tsx|jsx)$/.test(file)) {
      checkedFiles++;
      const content = fs.readFileSync(fullPath, 'utf8');
      
      // Check for inline style fontFamily
      if (/style\s*=\s*\{\{[^}]*fontFamily[^}]*\}\}/.test(content)) {
        errors.push(`⚠️  Component Override: Inline fontFamily detected in ${path.relative(ROOT_DIR, fullPath)}`);
      }

      // Check for Tailwind font classes other than standard weights or sans
      const fontClassRegex = /className=(?:\{`|'|")([^`'"]*)(?:`|'|")/g;
      let match;
      while ((match = fontClassRegex.exec(content)) !== null) {
        const classNames = match[1].split(/\s+/);
        classNames.forEach(cls => {
          if (cls.startsWith('font-')) {
            // Allow weights and sans/mono (mono is common for data/code)
            const allowed = ['font-thin', 'font-extralight', 'font-light', 'font-normal', 'font-medium', 'font-semibold', 'font-bold', 'font-extrabold', 'font-black', 'font-sans', 'font-mono'];
            if (!allowed.includes(cls) && !/font-\[.*\]/.test(cls)) { 
               if (cls === 'font-serif') {
                 errors.push(`⚠️  Component Override: Non-standard font class "${cls}" used in ${path.relative(ROOT_DIR, fullPath)}`);
               }
            }
          }
        });
      }
    }
  }
}

try {
  if (fs.existsSync(TARGET_DIR)) {
    scanDirectory(TARGET_DIR);
    console.log(`✅ Component Scan: Checked ${checkedFiles} files.`);
  } else {
    console.warn(`⚠️  Component Scan: Directory not found: ${TARGET_DIR}`);
  }
} catch (e) {
  errors.push(`❌ Component Scan: Error scanning files: ${e.message}`);
}

// 3. Report
console.log('\n--- Font Verification Report ---');
if (errors.length === 0) {
  console.log('🎉 All checks passed! Global font is correctly configured and no unauthorized overrides found.');
  process.exit(0);
} else {
  console.log(`${errors.length} issues found:`);
  errors.forEach(err => console.log(err));
  process.exit(1);
}
