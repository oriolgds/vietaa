import { existsSync, readFileSync } from 'node:fs';

const config = JSON.parse(readFileSync(new URL('./capacitor.config.json', import.meta.url), 'utf8'));

config.loggingBehavior = 'none';
config.android = {
  ...config.android,
  webContentsDebuggingEnabled: false,
};

const propertiesPath = new URL('./android/key.properties', import.meta.url);

if (existsSync(propertiesPath)) {
  const properties = {};

  for (const [index, rawLine] of readFileSync(propertiesPath, 'utf8').split(/\r?\n/).entries()) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) {
      continue;
    }

    const separator = line.search(/[=:]/);
    if (separator < 0) {
      throw new Error(`Invalid android/key.properties entry on line ${index + 1}; expected key=value.`);
    }

    properties[line.slice(0, separator).trim()] = line.slice(separator + 1).trim();
  }

  const signingOptions = {
    keystorePath: properties.storeFile,
    keystorePassword: properties.storePassword,
    keystoreAlias: properties.keyAlias,
    keystoreAliasPassword: properties.keyPassword,
  };

  if (Object.values(signingOptions).every(Boolean)) {
    config.android = {
      ...config.android,
      buildOptions: {
        ...config.android?.buildOptions,
        ...signingOptions,
      },
    };
  }
}

export default config;
