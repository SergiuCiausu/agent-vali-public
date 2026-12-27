import { describe, expect, it } from "vitest";
import { detectPlatform, parseApiResponse, platformApi } from "./platform.ts";

describe("detectPlatform", () => {
  it.each([
    [`<link href="//cdn.shopify.com/s/files/x.css">`, "shopify"],
    [`<body class="woocommerce-page"><link href="/wp-content/plugins/woocommerce/x.css">`, "woocommerce"],
    [`<link href="/wp-content/themes/x/style.css">`, "wordpress"],
    [`<script>require(["Magento_Ui/js/core/app"])</script>`, "magento"],
    [`<script>var prestashop = {"cart":{}};</script>`, "prestashop"],
    [`<link href="catalog/view/theme/default/stylesheet.css">`, "opencart"],
    [`<img src="https://gomagcdn.ro/domains/x/logo.png">`, "gomag"],
    ["<p>Salut</p>", "unknown"],
  ])("%s → %s", (html, platform) => expect(detectPlatform(html).platform).toBe(platform));

  it("headers and the generator tag count too", () => {
    expect(detectPlatform("", { "X-ShopId": "123" }).platform).toBe("shopify");
    expect(detectPlatform(`<meta name="generator" content="PrestaShop">`).platform).toBe("prestashop");
  });
});

describe("platform APIs", () => {
  it("WooCommerce Store API prices are in minor units", () => {
    const body = JSON.stringify([{ name: "Cablu", permalink: "https://ex.ro/produs/cablu/", sku: "C1", prices: { price: "41250", currency_code: "RON", currency_minor_unit: 2 } }]);
    expect(parseApiResponse("woocommerce", "https://ex.ro", body)).toEqual([{ title: "Cablu", url: "https://ex.ro/produs/cablu/", price: 412.5, currency: "RON", sku: "C1" }]);
  });
  it("Shopify suggest", () => {
    const body = JSON.stringify({ resources: { results: { products: [{ title: "Bec", url: "/products/bec", price: "12.00" }] } } });
    expect(parseApiResponse("shopify", "https://ex.ro", body)?.[0]).toMatchObject({ url: "https://ex.ro/products/bec", price: 12 });
  });
  it("an HTML or error answer is not an API answer", () => {
    expect(parseApiResponse("woocommerce", "https://ex.ro", "<html>")).toBeNull();
    expect(parseApiResponse("woocommerce", "https://ex.ro", `{"code":"rest_no_route"}`)).toBeNull();
  });
  it("URLs encode the query", () => {
    expect(platformApi("woocommerce", "https://ex.ro")!.url("3x2,5 mm")).toBe("https://ex.ro/wp-json/wc/store/v1/products?search=3x2%2C5%20mm&per_page=10");
    expect(platformApi("gomag", "https://ex.ro")).toBeNull();
  });
});
