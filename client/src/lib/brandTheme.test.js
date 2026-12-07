import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const indexCss = readFileSync(new URL("../index.css", import.meta.url), "utf8");
const reportsCss = readFileSync(new URL("../pages/Reports.css", import.meta.url), "utf8");
const authenticatedShell = readFileSync(new URL("../components/AuthenticatedAppShell.tsx", import.meta.url), "utf8");

function assertRuleContains(css, selector, expected) {
  const bodies = [];
  for (const match of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const prelude = match[1].replace(/\/\*[\s\S]*?\*\//g, "").trim();
    const selectors = prelude.split(",").map((part) => part.trim());
    if (selectors.includes(selector)) bodies.push(match[2]);
  }
  assert.ok(bodies.length, `CSS rule not found: ${selector}`);
  assert.ok(bodies.some((body) => expected.test(body)), `Expected ${selector} to match ${expected}`);
}

test("authenticated app declares a single institutional blue palette", () => {
  assert.match(authenticatedShell, /dashboard-shell dashboard-theme-blue/);
  assertRuleContains(indexCss, ".dashboard-theme-blue", /--gm-brand-blue:\s*#245f92\s*;/);
  assertRuleContains(indexCss, ".dashboard-theme-blue", /--gm-brand-blue-hover:\s*#1d5484\s*;/);
  assertRuleContains(indexCss, ".dashboard-theme-blue", /--gm-brand-blue-ink:\s*#1b3550\s*;/);
  assertRuleContains(indexCss, ".dashboard-theme-blue", /--gm-brand-blue-soft:\s*#eaf2f9\s*;/);
  assertRuleContains(indexCss, ".dashboard-theme-blue", /--gm-brand-blue-border:\s*#d8e3ee\s*;/);
  assertRuleContains(indexCss, ".dashboard-theme-blue", /--gm-brand-blue-focus:\s*rgba\(40, 95, 145, \.18\)\s*;/);
});

test("primary actions in Mural, Abordagens and Relatórios consume the shared token", () => {
  assertRuleContains(indexCss, ".mural-publish-button", /background:\s*var\(--gm-brand-blue\)/);
  assertRuleContains(indexCss, ".approach-action-button.is-primary", /background:\s*var\(--gm-brand-blue\)/);
  assertRuleContains(reportsCss, ".reports-refresh-button", /background:\s*var\(--gm-brand-blue\)/);
  assertRuleContains(indexCss, ".mural-page", /color:\s*var\(--gm-brand-blue-ink\)/);
  assertRuleContains(reportsCss, ".reports-section-heading h2", /color:\s*var\(--gm-brand-blue-ink\)/);
  assertRuleContains(indexCss, ".mural-hero", /border:\s*1px solid var\(--gm-brand-blue-border\)/);
  assertRuleContains(reportsCss, ".reports-empty-banner", /border:\s*1px solid var\(--gm-brand-blue-border\)/);
});

test("semantic success and available states retain their green treatment", () => {
  assertRuleContains(indexCss, ".approach-conversion-status.is-disponivel", /#e3f2ef/);
  assertRuleContains(indexCss, ".approach-form-success", /#e9f7f0/);
  assertRuleContains(reportsCss, ".reports-metric-card.is-forest .reports-metric-icon", /#e8f2e9/);
});
