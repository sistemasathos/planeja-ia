import * as nodeModule from "node:module";
import { load } from "./strip-types-loader.mjs";

if (typeof nodeModule.registerHooks === "function") {
  nodeModule.registerHooks({ load });
} else {
  await nodeModule.register(new URL("./strip-types-loader.mjs", import.meta.url), import.meta.url);
}
