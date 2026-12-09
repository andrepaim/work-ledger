/** Which part of the code may depend on which. `npm run lint` fails on any violation. */
module.exports = {
  forbidden: [
    {
      name: "core-is-pure",
      comment:
        "The core computes from its arguments. It uses no Node built-in: no files, network, clock, process or randomness.",
      severity: "error",
      from: { path: "^src/core/" },
      to: { dependencyTypes: ["core"] },
    },
    {
      name: "core-stands-alone",
      comment: "The core depends on nothing outside itself: no other part of the app and no package.",
      severity: "error",
      from: { path: "^src/core/" },
      to: { pathNot: "^src/core/" },
    },
    {
      name: "store-on-core-only",
      comment: "The store uses the core and nothing else of the application.",
      severity: "error",
      from: { path: "^src/store/" },
      to: { path: "^src/", pathNot: "^src/(core|store)/" },
    },
    {
      name: "web-on-core-and-store-only",
      comment: "The pages and the server use the core and the store, and nothing else of the application.",
      severity: "error",
      from: { path: "^src/web/" },
      to: { path: "^src/", pathNot: "^src/(core|store|web)/" },
    },
    {
      name: "connectors-on-core-only",
      comment:
        "A connector runs its source tool with Node's built-ins and uses the core, and nothing else: no other part of the application and no package.",
      severity: "error",
      from: { path: "^src/connectors/" },
      to: { pathNot: "^src/(core|connectors)/", dependencyTypesNot: ["core"] },
    },
    {
      name: "intake-on-core-store-connectors-and-the-reader-only",
      comment:
        "The intake runs an import with the core, the store and the connectors, and reads documents through the reader of extraction, src/extraction/reader.ts, and nothing else: no other module of extraction, no other part of the application, no package and no Node built-in, so no clock or randomness of its own.",
      severity: "error",
      from: { path: "^src/intake/" },
      to: { pathNot: "^src/(core|store|connectors|intake)/|^src/extraction/reader\\.ts$" },
    },
    {
      name: "nothing-below-on-intake",
      comment: "The core, the store and the connectors are what the intake runs; none of them depends on it.",
      severity: "error",
      from: { path: "^src/(core|store|connectors)/" },
      to: { path: "^src/intake/" },
    },
    {
      name: "extraction-on-core-only",
      comment:
        "Extraction reaches the model with Node's built-ins and jose, which verifies the sign-in's ID token, and uses the core, and nothing else: no other part of the application and no other package.",
      severity: "error",
      from: { path: "^src/extraction/" },
      to: { pathNot: "^src/(core|extraction)/|^node_modules/jose/", dependencyTypesNot: ["core"] },
    },
    {
      name: "extraction-files-only-in-the-keeper",
      comment:
        "The sign-in is written to disk in one place only: in extraction, only the file-backed keeper uses the file system, so no other module can write a credential to a file or read one from it.",
      severity: "error",
      from: { path: "^src/extraction/", pathNot: "^src/extraction/chatgpt/file-keeper\\.ts$" },
      to: { dependencyTypes: ["core"], path: "^(node:)?fs(/promises)?$" },
    },
    {
      name: "nothing-below-on-extraction",
      comment: "The core, the store and the connectors do not depend on extraction.",
      severity: "error",
      from: { path: "^src/(core|store|connectors)/" },
      to: { path: "^src/extraction/" },
    },
    {
      name: "src-not-to-tests-or-scripts",
      comment: "Shipped code never depends on tests, on development scripts or on the programs that start it.",
      severity: "error",
      from: { path: "^src/" },
      to: { path: "^(test|scripts|bin)/" },
    },
    {
      name: "src-not-to-dev-packages",
      comment: "Shipped code depends only on packages listed under dependencies.",
      severity: "error",
      from: { path: "^src/" },
      to: { dependencyTypes: ["npm-dev", "npm-optional", "npm-peer", "npm-no-pkg", "npm-unknown"] },
    },
    {
      name: "no-circular",
      comment: "Two modules that need each other are one module, or share a third.",
      severity: "error",
      from: {},
      to: { circular: true },
    },
    {
      name: "not-to-unresolvable",
      comment: "Every import resolves to a file or an installed package.",
      severity: "error",
      from: {},
      to: { couldNotResolve: true },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    tsPreCompilationDeps: true,
    tsConfig: { fileName: "tsconfig.json" },
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["import", "node", "default", "types"] },
  },
};
