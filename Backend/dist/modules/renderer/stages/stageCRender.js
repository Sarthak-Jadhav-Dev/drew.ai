import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import Handlebars from 'handlebars';
import puppeteer from 'puppeteer-core';
const require = createRequire(import.meta.url);
function resolveMermaidScriptPath() {
    try {
        const resolved = require.resolve('mermaid/dist/mermaid.min.js');
        return fs.existsSync(resolved) ? resolved : null;
    }
    catch {
        return null;
    }
}
/**
 * Compile every `<pre class="mermaid">` block inside headless Chromium into inline vector SVG.
 * Uses local `mermaid/dist/mermaid.min.js` (100% offline, zero CDN dependency).
 * Invalid Mermaid blocks gracefully degrade to a styled fallback note without failing PDF export.
 */
async function compileMermaidDiagrams(page) {
    // Capture raw Mermaid source BEFORE injecting mermaid.min.js so its default
    // `startOnLoad: true` behavior can never pre-parse or mutate node contents.
    const rawCodes = await page.evaluate(() => {
        const nodes = Array.from(document.querySelectorAll('pre.mermaid'));
        return nodes.map((node, i) => {
            const code = (node.textContent || '').trim();
            node.classList.remove('mermaid');
            node.classList.add('drew-mermaid-pending');
            node.setAttribute('data-drew-mermaid-idx', String(i));
            return code;
        });
    });
    if (rawCodes.length === 0)
        return 0;
    const mermaidPath = resolveMermaidScriptPath();
    if (!mermaidPath)
        return 0;
    await page.addScriptTag({ path: mermaidPath });
    return page.evaluate(async (codes) => {
        const win = window;
        if (!win.mermaid)
            return 0;
        win.mermaid.initialize({
            startOnLoad: false,
            theme: 'neutral',
            securityLevel: 'strict',
            fontFamily: '"DM Sans", "Poppins", sans-serif',
            flowchart: {
                useMaxWidth: true,
                htmlLabels: true,
                curve: 'basis',
            },
            sequence: { useMaxWidth: true },
        });
        let rendered = 0;
        for (let i = 0; i < codes.length; i++) {
            const node = document.querySelector(`[data-drew-mermaid-idx="${i}"]`);
            const code = codes[i];
            if (!node || !code)
                continue;
            try {
                const { svg } = await win.mermaid.render(`drew-mermaid-${i}`, code);
                const wrapper = document.createElement('div');
                wrapper.className = 'mermaid-svg-wrap';
                wrapper.innerHTML = svg;
                const svgEl = wrapper.querySelector('svg');
                if (svgEl) {
                    svgEl.style.maxWidth = '100%';
                    svgEl.style.height = 'auto';
                    svgEl.style.display = 'block';
                    svgEl.style.margin = '0 auto';
                }
                node.replaceWith(wrapper);
                rendered += 1;
            }
            catch (err) {
                const fallback = document.createElement('div');
                fallback.className = 'diagram-placeholder';
                const caption = node.closest('figure')?.querySelector('figcaption')?.textContent?.trim();
                fallback.textContent = caption
                    ? `[diagram: ${caption}]`
                    : `[diagram could not be compiled]`;
                fallback.setAttribute('data-mermaid-error', err instanceof Error ? err.message : String(err));
                node.replaceWith(fallback);
            }
        }
        return rendered;
    }, rawCodes);
}
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const TEMPLATES_ROOT = path.resolve(__dirname, '../templates');
const templateCache = new Map();
function loadIsolatedTemplate(templateId) {
    const cached = templateCache.get(templateId);
    if (cached)
        return cached;
    const dir = path.join(TEMPLATES_ROOT, templateId);
    const hbsPath = path.join(dir, 'template.hbs');
    const cssPath = path.join(dir, 'styles.css');
    if (!fs.existsSync(hbsPath) || !fs.existsSync(cssPath)) {
        throw new Error(`Template "${templateId}" assets missing in ${dir}.`);
    }
    // Register isolated template compiler instance without mutating shared global helpers
    const hbs = Handlebars.create();
    const source = fs.readFileSync(hbsPath, 'utf-8');
    const css = fs.readFileSync(cssPath, 'utf-8');
    const compiled = hbs.compile(source, { noEscape: false });
    const bundle = { compiled, css };
    templateCache.set(templateId, bundle);
    return bundle;
}
/**
 * Compile self-contained server-side HTML (zero runtime JS required).
 * Also powers fast browser preview in the Frontend without re-running Module 1.
 */
export function renderHtmlFromContext(context) {
    const { compiled, css } = loadIsolatedTemplate(context.template_id);
    return compiled({
        ...context,
        inline_css: css,
    });
}
export function findChromeExecutable() {
    const envPath = process.env.CHROME_EXECUTABLE_PATH?.trim();
    if (envPath && fs.existsSync(envPath))
        return envPath;
    const candidates = process.platform === 'win32'
        ? [
            'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
            'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
            'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
        ]
        : process.platform === 'darwin'
            ? [
                '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
                '/Applications/Chromium.app/Contents/MacOS/Chromium',
                '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
            ]
            : [
                '/usr/bin/google-chrome',
                '/usr/bin/chromium',
                '/usr/bin/chromium-browser',
            ];
    for (const candidate of candidates) {
        if (fs.existsSync(candidate))
            return candidate;
    }
    throw new Error('No Chromium/Chrome executable found for PDF rendering. Install Chrome/Chromium or set CHROME_EXECUTABLE_PATH.');
}
/**
 * Pure structural QA validation usable without launching Chromium (e.g. fast unit tests).
 */
export function runStructuralLayoutQA(html, context) {
    const issues = [];
    for (const tocEntry of context.toc) {
        if (!html.includes(`id="${tocEntry.anchor}"`)) {
            issues.push({
                check: 'toc_integrity',
                severity: 'error',
                message: `TOC entry "${tocEntry.heading}" points to missing anchor "#${tocEntry.anchor}".`,
            });
        }
    }
    return {
        passed: issues.length === 0,
        page_count_rendered: context.stats.estimated_pages,
        issues,
        checked_at: new Date().toISOString(),
    };
}
/**
 * Stage C (HTML/CSS -> PDF) + Stage D (Deterministic Layout QA in headless Chromium).
 */
export async function runStageCRenderWithQA(context) {
    const html = renderHtmlFromContext(context);
    const executablePath = findChromeExecutable();
    const browser = await puppeteer.launch({
        executablePath,
        headless: true,
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--font-render-hinting=none',
        ],
    });
    try {
        const page = await browser.newPage();
        // A4 width at 96dpi ~ 794px, height ~ 1123px (minus default print margins)
        await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 1 });
        await page.setContent(html, { waitUntil: 'load' });
        await compileMermaidDiagrams(page);
        await page.emulateMediaType('print');
        // Stage D — Deterministic DOM-level layout QA checks before saving PDF
        const domAudit = await page.evaluate((templateId) => {
            const issues = [];
            const pageInnerHeight = 1010; // Approximate printable height of A4 at 96dpi
            const docHeight = Math.max(document.documentElement.scrollHeight, document.body.scrollHeight);
            const estimatedPages = Math.max(1, Math.ceil(docHeight / pageInnerHeight));
            // 1. Orphaned heading check (heading sitting in the last 36px of a page without content)
            const headings = Array.from(document.querySelectorAll('section.note-section h2.section-heading'));
            for (const h of headings) {
                const rect = h.getBoundingClientRect();
                const sectionEl = h.closest('section.note-section');
                const nextContent = sectionEl?.querySelector('.section-body');
                if (!nextContent || !nextContent.textContent?.trim()) {
                    issues.push({
                        check: 'orphaned_heading',
                        severity: 'error',
                        message: `Heading "${h.textContent?.trim()}" has no content body following it.`,
                    });
                    continue;
                }
                const bottomInPage = rect.bottom % pageInnerHeight;
                const nextRect = nextContent.getBoundingClientRect();
                const headingPage = Math.floor(rect.top / pageInnerHeight);
                const contentStartPage = Math.floor(nextRect.top / pageInnerHeight);
                const headingStyle = window.getComputedStyle(h);
                const sectionStyle = sectionEl ? window.getComputedStyle(sectionEl) : null;
                const hasBreakProtection = headingStyle.breakAfter === 'avoid' ||
                    headingStyle.pageBreakAfter === 'avoid' ||
                    sectionStyle?.breakInside === 'avoid' ||
                    sectionStyle?.pageBreakInside === 'avoid';
                if (!hasBreakProtection &&
                    bottomInPage > pageInnerHeight - 24 &&
                    contentStartPage > headingPage) {
                    issues.push({
                        check: 'orphaned_heading',
                        severity: 'error',
                        message: `Heading "${h.textContent?.trim()}" is orphaned at the bottom of page ${headingPage + 1}.`,
                    });
                }
            }
            // 2. Clipped code block, table, or image check
            const mainContainer = document.querySelector('main') || document.body;
            const containerRight = mainContainer.getBoundingClientRect().right + 2;
            const blocks = Array.from(document.querySelectorAll('pre, table, img'));
            for (const el of blocks) {
                const rect = el.getBoundingClientRect();
                if (rect.width > 0 && rect.right > containerRight) {
                    issues.push({
                        check: 'clipped_block',
                        severity: 'error',
                        message: `Element <${el.tagName.toLowerCase()}> overflows container right edge by ${Math.round(rect.right - containerRight)}px.`,
                    });
                }
            }
            // 3. Glossary sidebar overlap check for concept-map-sidebar template
            if (templateId === 'concept-map-sidebar') {
                const sidebar = document.querySelector('aside.glossary-sidebar');
                const mainCol = document.querySelector('.main-column');
                if (sidebar && mainCol) {
                    const sRect = sidebar.getBoundingClientRect();
                    const mRect = mainCol.getBoundingClientRect();
                    const pageRight = document.documentElement.clientWidth + 2;
                    if (sRect.left < mRect.right - 2) {
                        issues.push({
                            check: 'sidebar_overlap',
                            severity: 'error',
                            message: `Glossary sidebar overlaps main notes column by ${Math.round(mRect.right - sRect.left)}px.`,
                        });
                    }
                    if (sRect.right > pageRight) {
                        issues.push({
                            check: 'sidebar_overlap',
                            severity: 'error',
                            message: `Glossary sidebar overflows page right edge by ${Math.round(sRect.right - pageRight)}px.`,
                        });
                    }
                }
            }
            // 4. TOC integrity check
            const tocLinks = Array.from(document.querySelectorAll('nav.toc a[href^="#"]'));
            for (const link of tocLinks) {
                const href = link.getAttribute('href') || '';
                const targetId = href.slice(1);
                if (!targetId || !document.getElementById(targetId)) {
                    issues.push({
                        check: 'toc_integrity',
                        severity: 'error',
                        message: `Table of Contents link "${link.textContent?.trim()}" targets missing anchor "#${targetId}".`,
                    });
                }
            }
            return { issues, estimatedPages };
        }, context.template_id);
        const rawPdf = await page.pdf({
            format: 'A4',
            printBackground: true,
            preferCSSPageSize: true,
            tagged: true,
            displayHeaderFooter: false,
            margin: {
                top: '14mm',
                right: '12mm',
                bottom: '16mm',
                left: '12mm',
            },
        });
        const pdfBuffer = Buffer.from(rawPdf);
        // Count actual PDF page objects accurately
        const pageMatches = pdfBuffer.toString('latin1').match(/\/Type\s*\/Page\b(?!s)/g);
        const renderedPages = pageMatches ? pageMatches.length : domAudit.estimatedPages;
        const qaReport = {
            passed: domAudit.issues.length === 0,
            page_count_rendered: renderedPages,
            issues: domAudit.issues,
            checked_at: new Date().toISOString(),
        };
        return { html, pdfBuffer, qaReport };
    }
    finally {
        await browser.close();
    }
}
//# sourceMappingURL=stageCRender.js.map