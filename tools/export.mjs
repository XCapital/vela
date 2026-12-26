import { render } from "./render.mjs";
import { writeFileSync, mkdirSync } from "node:fs";
mkdirSync("dist", { recursive: true });
writeFileSync("dist/Vela.html", render(true));
