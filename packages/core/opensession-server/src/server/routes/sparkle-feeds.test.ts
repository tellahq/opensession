import { describe, expect, test } from "bun:test";
import { sparkleFeedFile } from "./sparkle-feeds";

describe("sparkleFeedFile", () => {
  const base = "/api/packages/clients/sparkle";

  test("names the appcast and archives of a feed", () => {
    expect(sparkleFeedFile(`${base}/acme/appcast.xml`)).toEqual({
      feed: "acme",
      file: "appcast.xml",
    });
    expect(sparkleFeedFile(`${base}/acme/Acme-0.1-42.zip`)).toEqual({
      feed: "acme",
      file: "Acme-0.1-42.zip",
    });
  });

  test("refuses anything that could leave the feed's folder", () => {
    expect(sparkleFeedFile(`${base}/acme/../config.json`)).toBeNull();
    expect(sparkleFeedFile(`${base}/../acme/appcast.xml`)).toBeNull();
    expect(sparkleFeedFile(`${base}/acme/sub/appcast.xml`)).toBeNull();
    expect(sparkleFeedFile(`${base}/acme/.hidden.xml`)).toBeNull();
    expect(sparkleFeedFile(`${base}/acme/a..zip`)).toBeNull();
    expect(sparkleFeedFile(`${base}/Acme/appcast.xml`)).toBeNull();
  });

  test("serves only feed file types", () => {
    expect(sparkleFeedFile(`${base}/acme/key.pem`)).toBeNull();
    expect(sparkleFeedFile(`${base}/acme/appcast`)).toBeNull();
    expect(sparkleFeedFile(`${base}/acme/`)).toBeNull();
  });
});
