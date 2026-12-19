import { cruise } from "dependency-cruiser";
import extractDepcruiseConfig from "dependency-cruiser/config-utl/extract-depcruise-config";
import extractTSConfig from "dependency-cruiser/config-utl/extract-ts-config";

const config = await extractDepcruiseConfig("./.dependency-cruiser.cjs");
const tsConfig = extractTSConfig("./tsconfig.json");

const result = await cruise(
  ["src"],
  {
    ...config.options,
    validate: true,
    ruleSet: {
      forbidden: config.forbidden ?? [],
    },
    outputType: "err-long",
  },
  undefined,
  { tsConfig },
);

const output = typeof result.output === "string" ? result.output : JSON.stringify(result.output);
if (output.trim().length > 0) {
  console.log(output.trim());
}

if (result.exitCode !== 0) {
  process.exit(result.exitCode);
}
