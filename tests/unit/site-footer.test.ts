import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SiteFooter } from "@/components/layout/SiteFooter";

describe("SiteFooter", () => {
  it("renders a link to the public GitHub repository with safe external link attributes", () => {
    const html = renderToStaticMarkup(React.createElement(SiteFooter));

    expect(html).toContain('href="https://github.com/systembydesign/open-app-store"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('aria-label="GitHub repository"');
    expect(html).toContain("<span>GitHub</span>");
  });

  it("renders the standard footer navigation links", () => {
    const html = renderToStaticMarkup(React.createElement(SiteFooter));

    expect(html).toContain('href="/"');
    expect(html).toContain('href="/browse"');
    expect(html).toContain('href="/submit"');
    expect(html).toContain('href="/terms"');
    expect(html).toContain('href="/privacy"');
    expect(html).toContain('href="/ip-policy"');
    expect(html).toContain("GNU AGPL v3.0 License");
  });
});
