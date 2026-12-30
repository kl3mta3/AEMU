const BUILDER_LANGS = {
  node: { name: 'Node.js', version: '22', file: ['.nvmrc', '.node-version'] },
  python: { name: 'Python', version: '3.13', file: ['.python-version'] },
  java: { name: 'Java', version: '21', file: [] },
  dotnet: { name: '.NET', version: '8.0.x', file: ['global.json'] },
  go: { name: 'Go', version: 'stable', file: ['go.mod'] },
  rust: { name: 'Rust', version: 'stable', file: [] },
  flutter: { name: 'Flutter', version: 'stable', file: [] },
  ruby: { name: 'Ruby', version: '3.3', file: ['.ruby-version'] },
  php: { name: 'PHP', version: '8.3', file: [] }
};

const BUILDER_NODES = {
  checkout: 'Get the code',
  setup: 'Set up a language',
  run: 'Run commands',
  upload: 'Save a build',
  release: 'Make a release',
  webhook: 'Call a webhook',
  uses: 'Use an action from GitHub',
  yaml: 'Custom step'
};

const BUILDER_GROUPS = ['Code and setup', 'Build and test', 'Builds and releases', 'Publish and deploy', 'Signing', 'Tell people', 'Security and checks', 'Flow', 'AEMU\'s own', 'Anything else'];
const BUILDER_GROUP_OF = { checkout: 'Code and setup', setup: 'Code and setup', run: 'Build and test', upload: 'Builds and releases', release: 'Builds and releases', webhook: 'Tell people', uses: 'Anything else', yaml: 'Anything else' };

function builderQuote(text) {
  return JSON.stringify(String(text === undefined || text === null ? '' : text));
}

function builderSecret(name) {
  return `\${{ secrets.${name} }}`;
}

function builderSlug(name) {
  return String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'action';
}

function builderHash(text) {
  let hash = 2166136261;
  for (let at = 0; at < text.length; at++) {
    hash ^= text.charCodeAt(at);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function builderBlock(key, text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').replace(/\s+$/, '').split('\n');
  return [`${key}: |`, ...lines.map(line => (line.trim() ? `  ${line.replace(/\s+$/, '')}` : ''))];
}

function builderList(text) {
  return String(text || '').split(/[\n,]/).map(part => part.trim()).filter(Boolean);
}

function builderWith(pairs) {
  const lines = [];
  for (const [key, value] of pairs) {
    if (value === undefined || value === null || value === '') continue;
    if (value === true || value === false) lines.push(`  ${key}: ${value}`);
    else if (typeof value === 'object' && value.raw !== undefined) lines.push(`  ${key}: ${value.raw}`);
    else if (String(value).includes('\n')) lines.push(...builderBlock(key, value).map(line => (line ? `  ${line}` : '')));
    else lines.push(`  ${key}: ${builderQuote(value)}`);
  }
  return lines.length ? ['with:', ...lines] : [];
}

function builderEnv(pairs) {
  const lines = pairs.filter(([, value]) => value !== undefined && value !== null && value !== '').map(([key, value]) => `  ${key}: ${typeof value === 'object' ? value.raw : builderQuote(value)}`);
  return lines.length ? ['env:', ...lines] : [];
}

const builderRaw = text => ({ raw: text });
const builderFromSecret = name => builderRaw(builderSecret(name));

const BUILDER_MORE = {
  cache: {
    name: 'Keep folders between runs', group: 'Code and setup', about: 'Saves folders at the end of a run and puts them back at the start of the next, so downloads and builds are not repeated.',
    fields: [['path', 'Folders to keep', 'area', { need: true, ph: 'One per line, such as\n~/.npm\nnode_modules' }], ['key', 'Name for this set', 'text', { def: '${{ runner.os }}-cache', hint: 'A different name starts a fresh set. Add ${{ hashFiles(\'**/package-lock.json\') }} to start fresh when that file changes.' }]],
    make: s => [{ name: 'Keep folders between runs', lines: ['uses: actions/cache@v4', ...builderWith([['path', builderList(s.path).join('\n')], ['key', s.key || '${{ runner.os }}-cache']])] }]
  },
  android: {
    name: 'Set up Android', group: 'Code and setup', about: 'Installs Java and the Android SDK so the app can be built.',
    fields: [['java', 'Java version', 'text', { def: '17' }]],
    make: s => [
      { name: 'Set up Java', lines: ['uses: actions/setup-java@v4', ...builderWith([['distribution', 'temurin'], ['java-version', s.java || '17']])] },
      { name: 'Set up Android', lines: ['uses: android-actions/setup-android@v3'] }
    ]
  },
  xcode: {
    name: 'Choose the Xcode version', group: 'Code and setup', about: 'Needs a Mac. GitHub\'s Macs have several versions of Xcode; this picks one.',
    fields: [['version', 'Version', 'text', { def: 'latest-stable', hint: 'Such as 16.2, or latest-stable.' }]],
    make: s => [{ name: 'Choose the Xcode version', lines: ['uses: maxim-lobanov/setup-xcode@v1', ...builderWith([['xcode-version', s.version || 'latest-stable']])] }]
  },
  buildx: {
    name: 'Set up Docker', group: 'Code and setup', about: 'Gets Docker ready to build images, including for other kinds of processor.',
    fields: [],
    make: () => [{ name: 'Set up Docker', lines: ['uses: docker/setup-buildx-action@v3'] }]
  },
  gradle: {
    name: 'Build an Android app', group: 'Build and test', about: 'Runs Gradle. Put Set up Android before it.',
    fields: [['task', 'Gradle task', 'text', { def: 'assembleRelease', hint: 'assembleRelease makes an APK, bundleRelease makes an AAB for Google Play.' }], ['folder', 'Folder with gradlew (optional)', 'text', { ph: 'the top of the repository' }]],
    make: s => [{ name: 'Build the Android app', lines: ['shell: bash', ...(s.folder ? [`working-directory: ${builderQuote(s.folder)}`] : []), 'run: |', '  chmod +x ./gradlew', `  ./gradlew ${s.task || 'assembleRelease'}`] }]
  },
  xcodebuild: {
    name: 'Build an iPhone or Mac app', group: 'Build and test', about: 'Runs xcodebuild. Needs a Mac.',
    fields: [['file', 'Workspace or project', 'text', { need: true, ph: 'App.xcworkspace or App.xcodeproj' }], ['scheme', 'Scheme', 'text', { need: true }], ['config', 'Configuration', 'text', { def: 'Release' }], ['destination', 'Destination', 'text', { def: 'generic/platform=iOS', hint: 'generic/platform=iOS for an iPhone, platform=macOS for a Mac.' }], ['more', 'Extra options (optional)', 'text', { ph: 'CODE_SIGNING_ALLOWED=NO' }]],
    make: s => [{ name: 'Build with Xcode', lines: ['shell: bash', 'run: |', `  xcodebuild ${/\.xcworkspace$/.test(s.file || '') ? '-workspace' : '-project'} ${builderQuote(s.file)} -scheme ${builderQuote(s.scheme)} -configuration ${builderQuote(s.config || 'Release')} -destination ${builderQuote(s.destination || 'generic/platform=iOS')} ${/-derivedDataPath/.test(s.more || '') ? '' : '-derivedDataPath build '}${s.more || ''} build`.replace(/\s+build$/, ' build')] }]
  },
  tauri: {
    name: 'Build a Tauri app', group: 'Build and test', about: 'Installs the packages and runs the Tauri build. Put Set up Node.js and Set up Rust before it.',
    fields: [['linux', 'On Linux, install the system libraries Tauri needs first', 'tick', { def: true }], ['args', 'Extra options (optional)', 'text', { ph: '--target universal-apple-darwin' }]],
    make: s => [
      ...(s.linux === false ? [] : [{ name: 'Install what Tauri needs on Linux', lines: ['if: ${{ runner.os == \'Linux\' }}', 'shell: bash', 'run: |', '  sudo apt-get update', '  sudo apt-get install -y --no-install-recommends libwebkit2gtk-4.1-dev libgtk-3-dev libayatana-appindicator3-dev librsvg2-dev libxdo-dev libssl-dev build-essential pkg-config patchelf'], own: true }]),
      { name: 'Build the Tauri app', lines: ['shell: bash', 'run: |', '  npm ci', `  npx tauri build ${s.args || ''}`.replace(/\s+$/, '')] }
    ]
  },
  electron: {
    name: 'Build an Electron app', group: 'Build and test', about: 'Installs the packages and runs electron-builder without publishing. Put Set up Node.js before it.',
    fields: [['args', 'Extra options (optional)', 'text', { ph: '--win --x64' }]],
    make: s => [{ name: 'Build the Electron app', lines: ['shell: bash', 'run: |', '  npm ci', `  npx electron-builder --publish never ${s.args || ''}`.replace(/\s+$/, '')] }]
  },
  unity: {
    name: 'Build a Unity project', group: 'Build and test', about: 'Uses GameCI. It needs your Unity licence, email and password as secrets.',
    fields: [['target', 'Build for', 'choice', { def: 'StandaloneWindows64', options: [['StandaloneWindows64', 'Windows'], ['StandaloneOSX', 'Mac'], ['StandaloneLinux64', 'Linux'], ['Android', 'Android'], ['iOS', 'iPhone'], ['WebGL', 'Web']] }], ['licence', 'Secret with the Unity licence', 'secret', { def: 'UNITY_LICENSE' }], ['email', 'Secret with the Unity email', 'secret', { def: 'UNITY_EMAIL' }], ['password', 'Secret with the Unity password', 'secret', { def: 'UNITY_PASSWORD' }]],
    make: s => [{ name: 'Build the Unity project', lines: ['uses: game-ci/unity-builder@v4', ...builderEnv([['UNITY_LICENSE', builderFromSecret(s.licence)], ['UNITY_EMAIL', builderFromSecret(s.email)], ['UNITY_PASSWORD', builderFromSecret(s.password)]]), ...builderWith([['targetPlatform', s.target || 'StandaloneWindows64']])] }]
  },
  docker: {
    name: 'Build a Docker image', group: 'Build and test', about: 'Builds an image from a Dockerfile, and can send it to a registry. To send it, put Sign in to a container registry before it.',
    fields: [['tags', 'Image names', 'area', { need: true, ph: 'One per line, such as\nghcr.io/owner/app:latest' }], ['context', 'Folder to build from', 'text', { def: '.' }], ['file', 'Dockerfile (optional)', 'text', { ph: 'Dockerfile' }], ['push', 'Send the image to the registry', 'tick', { def: false }]],
    make: s => [{ name: 'Build the Docker image', lines: ['uses: docker/build-push-action@v6', ...builderWith([['context', s.context || '.'], ['file', s.file], ['tags', builderList(s.tags).join('\n')], ['push', !!s.push]])] }]
  },
  testreport: {
    name: 'Show test results on the run', group: 'Build and test', about: 'Reads a test results file and shows passes and failures on the run\'s page.', perms: ['checks: write'],
    fields: [['path', 'Results files', 'text', { need: true, ph: 'test-results/*.xml' }], ['reporter', 'Their format', 'choice', { def: 'java-junit', options: [['java-junit', 'JUnit XML'], ['jest-junit', 'Jest JUnit'], ['dotnet-trx', '.NET TRX'], ['mocha-json', 'Mocha JSON'], ['dart-json', 'Dart or Flutter JSON']] }], ['heading', 'Title', 'text', { def: 'Tests' }]],
    make: s => [{ name: 'Show the test results', lines: ['uses: dorny/test-reporter@v2', ...builderWith([['name', s.heading || 'Tests'], ['path', s.path], ['reporter', s.reporter || 'java-junit']])], always: true }]
  },
  coverage: {
    name: 'Send coverage to Codecov', group: 'Build and test', about: 'Uploads a coverage report to Codecov.',
    fields: [['token', 'Secret with the Codecov token', 'secret', { def: 'CODECOV_TOKEN' }], ['files', 'Coverage files (optional)', 'text', { ph: 'found automatically' }]],
    make: s => [{ name: 'Send coverage to Codecov', lines: ['uses: codecov/codecov-action@v5', ...builderWith([['token', builderFromSecret(s.token)], ['files', s.files]])] }]
  },
  download: {
    name: 'Fetch a build from an earlier job', group: 'Builds and releases', about: 'Brings back files that an earlier job in this action saved with Save a build.',
    fields: [['name', 'Name of the build (optional)', 'text', { ph: 'every build' }], ['path', 'Put the files in', 'text', { def: 'builds' }]],
    make: s => [{ name: `Fetch ${s.name || 'the builds'}`, lines: ['uses: actions/download-artifact@v4', ...builderWith([['name', s.name], ['path', s.path || 'builds']])] }]
  },
  releasefiles: {
    name: 'Add files to a release', group: 'Builds and releases', about: 'Attaches files to a release that already exists.', perms: ['contents: write'],
    fields: [['tag', 'The release\'s tag', 'text', { need: true, ph: 'v1.2.0 or ${{ github.event.release.tag_name }}' }], ['files', 'Files to attach', 'area', { need: true, ph: 'One per line, such as\ndist/*.zip' }]],
    make: s => [{ name: 'Add files to the release', lines: ['uses: softprops/action-gh-release@v2', ...builderWith([['tag_name', s.tag], ['files', builderList(s.files).join('\n')]])] }]
  },
  tag: {
    name: 'Create a tag', group: 'Builds and releases', about: 'Tags the commit the action ran on and pushes the tag. Put Get the code before it.', perms: ['contents: write'],
    fields: [['tag', 'Tag', 'text', { def: 'v${{ github.run_number }}' }]],
    make: s => [{ name: 'Create a tag', lines: ['shell: bash', ...builderEnv([['NEW_TAG', s.tag || 'v${{ github.run_number }}']]), 'run: |', '  git config user.name "github-actions[bot]"', '  git config user.email "41898282+github-actions[bot]@users.noreply.github.com"', '  git tag "$NEW_TAG"', '  git push origin "$NEW_TAG"'] }]
  },
  registry: {
    name: 'Sign in to a container registry', group: 'Publish and deploy', about: 'Signs Docker in so an image can be sent. For GitHub\'s own registry nothing else is needed.',
    perms: s => (s.where === 'hub' || s.where === 'other' ? [] : ['packages: write']),
    fields: [['where', 'Registry', 'choice', { def: 'ghcr', options: [['ghcr', 'GitHub (ghcr.io)'], ['hub', 'Docker Hub'], ['other', 'Another one']] }], ['address', 'Its address', 'text', { ph: 'registry.example.com', show: s => s.where === 'other' }], ['user', 'Secret with the user name', 'secret', { def: 'REGISTRY_USER', show: s => s.where === 'hub' || s.where === 'other' }], ['pass', 'Secret with the password or token', 'secret', { def: 'REGISTRY_TOKEN', show: s => s.where === 'hub' || s.where === 'other' }]],
    make: s => [{ name: 'Sign in to the container registry', lines: ['uses: docker/login-action@v3', ...(s.where === 'hub' || s.where === 'other' ? builderWith([['registry', s.where === 'other' ? s.address : ''], ['username', builderFromSecret(s.user)], ['password', builderFromSecret(s.pass)]]) : builderWith([['registry', 'ghcr.io'], ['username', builderRaw('${{ github.actor }}')], ['password', builderRaw('${{ secrets.GITHUB_TOKEN }}')]]))] }]
  },
  npm: {
    name: 'Publish to npm', group: 'Publish and deploy', about: 'Publishes the package. Put Set up Node.js before it.',
    fields: [['token', 'Secret with the npm token', 'secret', { def: 'NPM_TOKEN' }], ['open', 'Publish it as public', 'tick', { def: true }]],
    make: s => [{ name: 'Publish to npm', lines: ['shell: bash', ...builderEnv([['NODE_AUTH_TOKEN', builderFromSecret(s.token)]]), 'run: |', '  npm config set //registry.npmjs.org/:_authToken "$NODE_AUTH_TOKEN"', `  npm publish${s.open === false ? '' : ' --access public'}`] }]
  },
  pypi: {
    name: 'Publish to PyPI', group: 'Publish and deploy', about: 'Builds the package and uploads it. Put Set up Python before it.',
    fields: [['token', 'Secret with the PyPI token', 'secret', { def: 'PYPI_TOKEN' }]],
    make: s => [
      { name: 'Build the Python package', lines: ['shell: bash', 'run: |', '  python -m pip install --upgrade build', '  python -m build'] },
      { name: 'Publish to PyPI', lines: ['uses: pypa/gh-action-pypi-publish@release/v1', ...builderWith([['password', builderFromSecret(s.token)]])] }
    ]
  },
  nuget: {
    name: 'Publish to NuGet', group: 'Publish and deploy', about: 'Pushes the packages that an earlier step packed.',
    fields: [['token', 'Secret with the NuGet key', 'secret', { def: 'NUGET_KEY' }], ['files', 'Packages', 'text', { def: '**/*.nupkg' }]],
    make: s => [{ name: 'Publish to NuGet', lines: ['shell: bash', ...builderEnv([['NUGET_KEY', builderFromSecret(s.token)]]), 'run: |', `  dotnet nuget push ${builderQuote(s.files || '**/*.nupkg')} --api-key "$NUGET_KEY" --source https://api.nuget.org/v3/index.json --skip-duplicate`] }]
  },
  crates: {
    name: 'Publish to crates.io', group: 'Publish and deploy', about: 'Publishes the Rust crate. Put Set up Rust before it.',
    fields: [['token', 'Secret with the crates.io token', 'secret', { def: 'CARGO_TOKEN' }]],
    make: s => [{ name: 'Publish to crates.io', lines: ['shell: bash', ...builderEnv([['CARGO_REGISTRY_TOKEN', builderFromSecret(s.token)]]), 'run: |', '  cargo publish'] }]
  },
  pages: {
    name: 'Publish to GitHub Pages', group: 'Publish and deploy', about: 'Puts a folder online as the repository\'s website. In the repository\'s Settings, Pages, the source must be GitHub Actions.', perms: ['pages: write', 'id-token: write'],
    fields: [['folder', 'Folder to publish', 'text', { need: true, ph: 'dist' }]],
    make: s => [
      { name: 'Get Pages ready', lines: ['uses: actions/configure-pages@v5'] },
      { name: 'Pack the site', lines: ['uses: actions/upload-pages-artifact@v3', ...builderWith([['path', s.folder]])] },
      { name: 'Publish to GitHub Pages', lines: ['uses: actions/deploy-pages@v4'] }
    ]
  },
  testflight: {
    name: 'Send to TestFlight', group: 'Publish and deploy', about: 'Uploads a signed app to App Store Connect. Needs a Mac and an App Store Connect API key.',
    fields: [['app', 'The app file', 'text', { need: true, ph: 'build/App.ipa' }], ['kind', 'It is for', 'choice', { def: 'ios', options: [['ios', 'iPhone or iPad'], ['macos', 'Mac']] }], ['issuer', 'Secret with the Issuer ID', 'secret', { def: 'APPLE_API_ISSUER' }], ['keyId', 'Secret with the Key ID', 'secret', { def: 'APPLE_API_KEY_ID' }], ['key', 'Secret with the private key', 'secret', { def: 'APPLE_API_PRIVATE_KEY' }]],
    make: s => [{ name: 'Send to TestFlight', lines: ['uses: apple-actions/upload-testflight-build@v3', ...builderWith([['app-path', s.app], ['app-type', s.kind || 'ios'], ['issuer-id', builderFromSecret(s.issuer)], ['api-key-id', builderFromSecret(s.keyId)], ['api-private-key', builderFromSecret(s.key)]])] }]
  },
  play: {
    name: 'Send to Google Play', group: 'Publish and deploy', about: 'Uploads a signed APK or AAB to a Google Play track.',
    fields: [['pack', 'Package name', 'text', { need: true, ph: 'com.example.app' }], ['files', 'The app file', 'text', { need: true, ph: 'app/build/outputs/bundle/release/app-release.aab' }], ['track', 'Track', 'choice', { def: 'internal', options: [['internal', 'Internal testing'], ['alpha', 'Closed testing'], ['beta', 'Open testing'], ['production', 'Production']] }], ['account', 'Secret with the service account JSON', 'secret', { def: 'PLAY_SERVICE_ACCOUNT' }]],
    make: s => [{ name: 'Send to Google Play', lines: ['uses: r0adkll/upload-google-play@v1', ...builderWith([['serviceAccountJsonPlainText', builderFromSecret(s.account)], ['packageName', s.pack], ['releaseFiles', s.files], ['track', s.track || 'internal']])] }]
  },
  scp: {
    name: 'Copy files to a server', group: 'Publish and deploy', about: 'Copies files to your own server over SSH.',
    fields: [['source', 'Files or folders to copy', 'text', { need: true, ph: 'dist/*' }], ['target', 'Folder on the server', 'text', { need: true, ph: '/var/www/app' }], ['host', 'Secret with the server address', 'secret', { def: 'SSH_HOST' }], ['user', 'Secret with the user name', 'secret', { def: 'SSH_USER' }], ['key', 'Secret with the private key', 'secret', { def: 'SSH_KEY' }]],
    make: s => [{ name: 'Copy files to the server', lines: ['uses: appleboy/scp-action@v1', ...builderWith([['host', builderFromSecret(s.host)], ['username', builderFromSecret(s.user)], ['key', builderFromSecret(s.key)], ['source', s.source], ['target', s.target]])] }]
  },
  ssh: {
    name: 'Run commands on a server', group: 'Publish and deploy', about: 'Signs in to your own server over SSH and runs commands there.',
    fields: [['script', 'Commands', 'area', { need: true, ph: 'cd /var/www/app\n./restart.sh' }], ['host', 'Secret with the server address', 'secret', { def: 'SSH_HOST' }], ['user', 'Secret with the user name', 'secret', { def: 'SSH_USER' }], ['key', 'Secret with the private key', 'secret', { def: 'SSH_KEY' }]],
    make: s => [{ name: 'Run commands on the server', lines: ['uses: appleboy/ssh-action@v1', ...builderWith([['host', builderFromSecret(s.host)], ['username', builderFromSecret(s.user)], ['key', builderFromSecret(s.key)], ['script', `${String(s.script || '').replace(/\s+$/, '')}\n`]])] }]
  },
  ftp: {
    name: 'Upload by FTP', group: 'Publish and deploy', about: 'Uploads a folder to an FTP server, sending only what changed.',
    fields: [['local', 'Folder to upload', 'text', { def: './dist/', hint: 'End it with a slash.' }], ['remote', 'Folder on the server', 'text', { def: './', hint: 'End it with a slash.' }], ['server', 'Secret with the server address', 'secret', { def: 'FTP_SERVER' }], ['user', 'Secret with the user name', 'secret', { def: 'FTP_USER' }], ['pass', 'Secret with the password', 'secret', { def: 'FTP_PASSWORD' }]],
    make: s => [{ name: 'Upload by FTP', lines: ['uses: SamKirkland/FTP-Deploy-Action@v4.3.5', ...builderWith([['server', builderFromSecret(s.server)], ['username', builderFromSecret(s.user)], ['password', builderFromSecret(s.pass)], ['local-dir', s.local || './dist/'], ['server-dir', s.remote || './']])] }]
  },
  s3: {
    name: 'Upload to Amazon S3', group: 'Publish and deploy', about: 'Copies a folder to an S3 bucket.',
    fields: [['folder', 'Folder to upload', 'text', { need: true, ph: 'dist' }], ['bucket', 'Bucket, with a folder if you like', 'text', { need: true, ph: 'my-bucket/site' }], ['region', 'Region', 'text', { def: 'us-east-1' }], ['id', 'Secret with the access key ID', 'secret', { def: 'AWS_ACCESS_KEY_ID' }], ['key', 'Secret with the secret access key', 'secret', { def: 'AWS_SECRET_ACCESS_KEY' }], ['clean', 'Remove files from the bucket that are not in the folder', 'tick', { def: false }]],
    make: s => [
      { name: 'Sign in to Amazon', lines: ['uses: aws-actions/configure-aws-credentials@v4', ...builderWith([['aws-access-key-id', builderFromSecret(s.id)], ['aws-secret-access-key', builderFromSecret(s.key)], ['aws-region', s.region || 'us-east-1']])] },
      { name: 'Upload to S3', lines: ['shell: bash', 'run: |', `  aws s3 sync ${builderQuote(s.folder)} ${builderQuote(`s3://${String(s.bucket || '').replace(/^s3:\/\//, '')}`)}${s.clean ? ' --delete' : ''}`] }
    ]
  },
  azure: {
    name: 'Deploy to Azure App Service', group: 'Publish and deploy', about: 'Sends a folder or package to an Azure web app, using its publish profile.',
    fields: [['app', 'App name', 'text', { need: true }], ['pack', 'Folder or package', 'text', { def: '.' }], ['profile', 'Secret with the publish profile', 'secret', { def: 'AZURE_PUBLISH_PROFILE' }]],
    make: s => [{ name: 'Deploy to Azure', lines: ['uses: azure/webapps-deploy@v3', ...builderWith([['app-name', s.app], ['publish-profile', builderFromSecret(s.profile)], ['package', s.pack || '.']])] }]
  },
  gcs: {
    name: 'Upload to Google Cloud Storage', group: 'Publish and deploy', about: 'Copies a folder to a Google Cloud bucket.',
    fields: [['folder', 'Folder to upload', 'text', { need: true, ph: 'dist' }], ['bucket', 'Bucket', 'text', { need: true, ph: 'my-bucket' }], ['creds', 'Secret with the service account JSON', 'secret', { def: 'GCP_CREDENTIALS' }]],
    make: s => [
      { name: 'Sign in to Google Cloud', lines: ['uses: google-github-actions/auth@v2', ...builderWith([['credentials_json', builderFromSecret(s.creds)]])] },
      { name: 'Upload to Google Cloud Storage', lines: ['uses: google-github-actions/upload-cloud-storage@v2', ...builderWith([['path', s.folder], ['destination', s.bucket]])] }
    ]
  },
  cfpages: {
    name: 'Deploy to Cloudflare Pages', group: 'Publish and deploy', about: 'Publishes a folder to a Cloudflare Pages project.',
    fields: [['folder', 'Folder to publish', 'text', { need: true, ph: 'dist' }], ['project', 'Project name', 'text', { need: true }], ['token', 'Secret with the API token', 'secret', { def: 'CLOUDFLARE_API_TOKEN' }], ['account', 'Secret with the account ID', 'secret', { def: 'CLOUDFLARE_ACCOUNT_ID' }]],
    make: s => [{ name: 'Deploy to Cloudflare Pages', lines: ['uses: cloudflare/wrangler-action@v3', ...builderWith([['apiToken', builderFromSecret(s.token)], ['accountId', builderFromSecret(s.account)], ['command', `pages deploy ${s.folder} --project-name=${s.project}`]])] }]
  },
  vercel: {
    name: 'Deploy to Vercel', group: 'Publish and deploy', about: 'Deploys the project to Vercel. Put Set up Node.js before it.',
    fields: [['token', 'Secret with the Vercel token', 'secret', { def: 'VERCEL_TOKEN' }], ['live', 'Deploy to production', 'tick', { def: true }]],
    make: s => [{ name: 'Deploy to Vercel', lines: ['shell: bash', ...builderEnv([['VERCEL_TOKEN', builderFromSecret(s.token)]]), 'run: |', `  npx vercel deploy${s.live === false ? '' : ' --prod'} --yes --token "$VERCEL_TOKEN"`] }]
  },
  netlify: {
    name: 'Deploy to Netlify', group: 'Publish and deploy', about: 'Publishes a folder to a Netlify site. Put Set up Node.js before it.',
    fields: [['folder', 'Folder to publish', 'text', { need: true, ph: 'dist' }], ['token', 'Secret with the Netlify token', 'secret', { def: 'NETLIFY_AUTH_TOKEN' }], ['site', 'Secret with the site ID', 'secret', { def: 'NETLIFY_SITE_ID' }]],
    make: s => [{ name: 'Deploy to Netlify', lines: ['shell: bash', ...builderEnv([['NETLIFY_AUTH_TOKEN', builderFromSecret(s.token)], ['NETLIFY_SITE_ID', builderFromSecret(s.site)]]), 'run: |', `  npx netlify-cli deploy --prod --dir ${builderQuote(s.folder)}`] }]
  },
  signwin: {
    name: 'Sign a Windows program', group: 'Signing', about: 'Signs programs with your code-signing certificate. Needs a Windows machine. Keep the certificate as a secret, as base64 text of the .pfx file.',
    fields: [['files', 'Files to sign', 'text', { need: true, ph: 'dist\\*.exe' }], ['cert', 'Secret with the certificate (base64)', 'secret', { def: 'WINDOWS_CERTIFICATE' }], ['pass', 'Secret with its password', 'secret', { def: 'WINDOWS_CERTIFICATE_PASSWORD' }]],
    make: s => [{ name: 'Sign the Windows program', lines: ['shell: pwsh', ...builderEnv([['CERT_TEXT', builderFromSecret(s.cert)], ['CERT_PASSWORD', builderFromSecret(s.pass)], ['SIGN_FILES', s.files]]), 'run: |', '  $pfx = Join-Path $env:RUNNER_TEMP "sign.pfx"', '  [IO.File]::WriteAllBytes($pfx, [Convert]::FromBase64String($env:CERT_TEXT))', '  $tool = Get-ChildItem "C:\\Program Files (x86)\\Windows Kits\\10\\bin\\*\\x64\\signtool.exe" | Sort-Object FullName | Select-Object -Last 1', '  foreach ($file in Get-ChildItem $env:SIGN_FILES) {', '    & $tool.FullName sign /f $pfx /p $env:CERT_PASSWORD /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 $file.FullName', '    if ($LASTEXITCODE -ne 0) { exit 1 }', '  }', '  Remove-Item $pfx'] }]
  },
  signmac: {
    name: 'Sign a Mac app', group: 'Signing', about: 'Signs an app with your Developer ID certificate, and can have Apple check it. Needs a Mac. Keep the certificate as a secret, as base64 text of the .p12 file.',
    fields: [['app', 'The app', 'text', { need: true, ph: 'build/App.app' }], ['identity', 'Signing identity', 'text', { need: true, ph: 'Developer ID Application: Your Name (TEAMID)' }], ['cert', 'Secret with the certificate (base64)', 'secret', { def: 'APPLE_CERTIFICATE' }], ['pass', 'Secret with its password', 'secret', { def: 'APPLE_CERTIFICATE_PASSWORD' }], ['notarize', 'Have Apple check it (notarize)', 'tick', { def: false }], ['appleId', 'Secret with the Apple ID', 'secret', { def: 'APPLE_ID', show: s => !!s.notarize }], ['applePass', 'Secret with the app-specific password', 'secret', { def: 'APPLE_PASSWORD', show: s => !!s.notarize }], ['team', 'Secret with the Team ID', 'secret', { def: 'APPLE_TEAM_ID', show: s => !!s.notarize }]],
    make: s => [
      { name: 'Put the signing certificate in place', lines: ['uses: apple-actions/import-codesign-certs@v3', ...builderWith([['p12-file-base64', builderFromSecret(s.cert)], ['p12-password', builderFromSecret(s.pass)]])] },
      { name: 'Sign the Mac app', lines: ['shell: bash', ...builderEnv([['SIGN_APP', s.app], ['SIGN_IDENTITY', s.identity]]), 'run: |', '  SIGN_APP="$(compgen -G "$SIGN_APP" | head -n 1)"', '  codesign --force --deep --options runtime --timestamp --sign "$SIGN_IDENTITY" "$SIGN_APP"', '  codesign --verify --deep --strict "$SIGN_APP"'] },
      ...(s.notarize ? [{ name: 'Have Apple check the app', lines: ['shell: bash', ...builderEnv([['SIGN_APP', s.app], ['NOTARY_ID', builderFromSecret(s.appleId)], ['NOTARY_PASSWORD', builderFromSecret(s.applePass)], ['NOTARY_TEAM', builderFromSecret(s.team)]]), 'run: |', '  SIGN_APP="$(compgen -G "$SIGN_APP" | head -n 1)"', '  ditto -c -k --keepParent "$SIGN_APP" "$RUNNER_TEMP/notarize.zip"', '  xcrun notarytool submit "$RUNNER_TEMP/notarize.zip" --apple-id "$NOTARY_ID" --password "$NOTARY_PASSWORD" --team-id "$NOTARY_TEAM" --wait', '  xcrun stapler staple "$SIGN_APP"'] }] : [])
    ]
  },
  signandroid: {
    name: 'Sign an Android app', group: 'Signing', about: 'Signs the APK or AAB files in a folder with your keystore. Keep the keystore as a secret, as base64 text.',
    fields: [['folder', 'Folder with the built app', 'text', { def: 'app/build/outputs/apk/release' }], ['store', 'Secret with the keystore (base64)', 'secret', { def: 'ANDROID_KEYSTORE' }], ['alias', 'Secret with the key alias', 'secret', { def: 'ANDROID_KEY_ALIAS' }], ['storePass', 'Secret with the keystore password', 'secret', { def: 'ANDROID_KEYSTORE_PASSWORD' }], ['keyPass', 'Secret with the key password', 'secret', { def: 'ANDROID_KEY_PASSWORD' }]],
    make: s => [{ name: 'Sign the Android app', lines: ['uses: r0adkll/sign-android-release@v1', ...builderWith([['releaseDirectory', s.folder || 'app/build/outputs/apk/release'], ['signingKeyBase64', builderFromSecret(s.store)], ['alias', builderFromSecret(s.alias)], ['keyStorePassword', builderFromSecret(s.storePass)], ['keyPassword', builderFromSecret(s.keyPass)]])] }]
  },
  email: {
    name: 'Send an email', group: 'Tell people', about: 'Sends an email through your own mail server.',
    fields: [['to', 'To', 'text', { need: true, ph: 'team@example.com' }], ['from', 'From', 'text', { need: true, ph: 'Builds <builds@example.com>' }], ['subject', 'Subject', 'text', { def: '${{ github.workflow }} in ${{ github.repository }}: ${{ job.status }}' }], ['body', 'Message', 'area', { def: 'See ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}' }], ['server', 'Mail server', 'text', { need: true, ph: 'smtp.example.com' }], ['port', 'Port', 'number', { def: 587 }], ['user', 'Secret with the user name', 'secret', { def: 'MAIL_USER' }], ['pass', 'Secret with the password', 'secret', { def: 'MAIL_PASSWORD' }]],
    make: s => [{ name: 'Send an email', lines: ['uses: dawidd6/action-send-mail@v6', ...builderWith([['server_address', s.server], ['server_port', builderRaw(String(parseInt(s.port, 10) || 587))], ['username', builderFromSecret(s.user)], ['password', builderFromSecret(s.pass)], ['to', s.to], ['from', s.from], ['subject', s.subject || '${{ github.workflow }}: ${{ job.status }}'], ['body', s.body || 'See the run on GitHub.']])], always: true }]
  },
  comment: {
    name: 'Comment on the pull request', group: 'Tell people', about: 'Adds a comment to the pull request or issue that started the action. It does nothing on other kinds of run.', perms: ['pull-requests: write', 'issues: write'],
    fields: [['text', 'Comment', 'area', { need: true, ph: 'The build finished.' }]],
    make: s => [{ name: 'Comment on the pull request', lines: ['if: ${{ github.event.pull_request || github.event.issue }}', 'uses: actions/github-script@v7', ...builderEnv([['COMMENT_TEXT', s.text]]), 'with:', '  script: |', '    const number = (context.payload.pull_request || context.payload.issue).number;', '    await github.rest.issues.createComment({ owner: context.repo.owner, repo: context.repo.repo, issue_number: number, body: process.env.COMMENT_TEXT });'], own: true }]
  },
  summary: {
    name: 'Write on the run\'s summary', group: 'Tell people', about: 'Adds text to the summary shown at the top of the run. It accepts Markdown.',
    fields: [['text', 'Text', 'area', { need: true, ph: '### Build finished\nEverything passed.' }]],
    make: s => [{ name: 'Write the summary', lines: ['shell: bash', ...builderEnv([['SUMMARY_TEXT', s.text]]), 'run: |', '  printf \'%s\\n\' "$SUMMARY_TEXT" >> "$GITHUB_STEP_SUMMARY"'] }]
  },
  aemutask: {
    name: 'Start a Scheduled Task in AEMU', group: 'Tell people', about: 'Calls AEMU\'s webhook on one of your runners to run a Scheduled Task. Make a key under Settings, Webhooks, and keep the runner\'s address and the key as secrets.',
    fields: [['task', 'Task name or ID', 'text', { need: true }], ['address', 'Secret with the address, such as https://your-runner/hook', 'secret', { def: 'AEMU_HOOK_URL' }], ['key', 'Secret with the webhook key', 'secret', { def: 'AEMU_HOOK_KEY' }]],
    make: s => [{ name: 'Start the Scheduled Task', lines: ['shell: bash', ...builderEnv([['AEMU_URL', builderFromSecret(s.address)], ['AEMU_KEY', builderFromSecret(s.key)], ['AEMU_BODY', JSON.stringify({ task: s.task, values: { repository: '${{ github.repository }}', run: '${{ github.run_id }}', result: '${{ job.status }}' } })]]), 'run: |', '  curl -sS --fail-with-body -X POST -H "Content-Type: application/json" -H "X-AEMU-Key: $AEMU_KEY" -d "$AEMU_BODY" "${AEMU_URL%/}/run"'] }]
  },
  codeql: {
    name: 'Scan the code with CodeQL', group: 'Security and checks', about: 'GitHub\'s own scan for security problems. Results appear under the repository\'s Security tab. Put Get the code before it.', perms: ['security-events: write'],
    fields: [['languages', 'Languages', 'text', { ph: 'javascript, python', hint: 'Leave empty and CodeQL works them out.' }]],
    make: s => [
      { name: 'Start CodeQL', lines: ['uses: github/codeql-action/init@v3', ...builderWith([['languages', builderList(s.languages).join(', ')]])] },
      { name: 'Build for CodeQL', lines: ['uses: github/codeql-action/autobuild@v3'] },
      { name: 'Scan with CodeQL', lines: ['uses: github/codeql-action/analyze@v3'] }
    ]
  },
  depreview: {
    name: 'Check new dependencies', group: 'Security and checks', about: 'On a pull request, fails if it adds a dependency with a known security problem. It only works on pull requests.',
    fields: [],
    make: () => [{ name: 'Check new dependencies', lines: ['if: ${{ github.event_name == \'pull_request\' }}', 'uses: actions/dependency-review-action@v4'], own: true }]
  },
  gitleaks: {
    name: 'Look for leaked secrets', group: 'Security and checks', about: 'Scans the repository for passwords and keys committed by mistake. Tick the full history on Get the code.',
    fields: [],
    make: () => [{ name: 'Look for leaked secrets', lines: ['uses: gitleaks/gitleaks-action@v2', 'env:', '  GITHUB_TOKEN: ${{ secrets.GITHUB_TOKEN }}'] }]
  },
  dispatch: {
    name: 'Start another action', group: 'Flow', about: 'Starts another action in this repository. That action must allow starting by hand.', perms: ['actions: write'],
    fields: [['file', 'Its file name', 'text', { need: true, ph: 'deploy.yml' }], ['branch', 'On this branch (optional)', 'text', { ph: 'the branch this run is on' }]],
    make: s => [{ name: `Start ${s.file || 'another action'}`, lines: ['shell: bash', 'env:', '  GH_TOKEN: ${{ github.token }}', 'run: |', `  gh workflow run ${builderQuote(s.file)} --repo "$GITHUB_REPOSITORY" --ref ${s.branch ? builderQuote(s.branch) : '"$GITHUB_REF_NAME"'}`] }]
  },
  emulator: {
    name: 'Run commands on an Android emulator', group: 'AEMU\'s own', about: 'Starts an Android emulator and runs commands while it is up, such as your instrumented tests. Use a Linux machine.',
    fields: [['api', 'Android API level', 'number', { def: 34 }], ['script', 'Commands to run while it is up', 'area', { need: true, ph: './gradlew connectedCheck' }]],
    make: s => [
      { name: 'Let the emulator use hardware acceleration', lines: ['if: ${{ runner.os == \'Linux\' }}', 'shell: bash', 'run: |', '  echo \'KERNEL=="kvm", GROUP="kvm", MODE="0666", OPTIONS+="static_node=kvm"\' | sudo tee /etc/udev/rules.d/99-kvm4all.rules', '  sudo udevadm control --reload-rules', '  sudo udevadm trigger --name-match=kvm'], own: true },
      { name: 'Run on the Android emulator', lines: ['uses: reactivecircus/android-emulator-runner@v2', ...builderWith([['api-level', builderRaw(String(parseInt(s.api, 10) || 34))], ['arch', 'x86_64'], ['script', `${String(s.script || '').replace(/\s+$/, '')}\n`]])] }
    ]
  },
  simulator: {
    name: 'Start an iPhone simulator', group: 'AEMU\'s own', about: 'Boots an iPhone simulator so later steps can install and test on it. Needs a Mac.',
    fields: [['device', 'Device', 'text', { def: 'iPhone 16' }]],
    make: s => [{ name: `Start the ${s.device || 'iPhone 16'} simulator`, lines: ['shell: bash', ...builderEnv([['SIM_DEVICE', s.device || 'iPhone 16']]), 'run: |', '  xcrun simctl boot "$SIM_DEVICE"', '  xcrun simctl bootstatus "$SIM_DEVICE" -b'] }]
  }
};

for (const [type, spec] of Object.entries(BUILDER_MORE)) {
  BUILDER_NODES[type] = spec.name;
  BUILDER_GROUP_OF[type] = spec.group;
}

function builderMakes(step) {
  const top = String(step.folder || '').trim().replace(/^\.\//, '').replace(/\/+$/, '');
  const under = path => (top && top !== '.' ? `${top}/${path}` : path);
  const arg = String(step.args || '');
  if (step.type === 'gradle') {
    const task = String(step.task || 'assembleRelease');
    const paths = [];
    if (/assemble|build/i.test(task)) paths.push(under('**/build/outputs/apk/**/*.apk'));
    if (/bundle/i.test(task)) paths.push(under('**/build/outputs/bundle/**/*.aab'));
    return { paths, sure: true };
  }
  if (step.type === 'xcodebuild') return /-derivedDataPath/.test(step.more || '') ? { paths: [] } : { paths: ['build/Build/Products/*/*.app'], sure: true };
  if (step.type === 'tauri') {
    const target = /--target[ =](\S+)/.exec(arg);
    return { paths: [`src-tauri/target/${target ? `${target[1]}/` : ''}${/--debug/.test(arg) ? 'debug' : 'release'}/bundle`], sure: true };
  }
  if (step.type === 'electron') return { paths: ['dist/*.exe', 'dist/*.dmg', 'dist/*.zip', 'dist/*.AppImage', 'dist/*.deb'], sure: true };
  if (step.type === 'unity') return { paths: ['build'], sure: true };
  if (step.type === 'pypi') return { paths: ['dist'], sure: true };
  if (step.type === 'download') return { paths: [String(step.path || 'builds').replace(/^\.\//, '').replace(/\/+$/, '')], sure: true };
  if (step.type !== 'run') return { paths: [] };
  const text = String(step.text || '');
  const known = [
    [/flutter build apk/, 'build/app/outputs/flutter-apk/*.apk'],
    [/flutter build appbundle/, 'build/app/outputs/bundle/release/*.aab'],
    [/flutter build web/, 'build/web'],
    [/python3? -m build/, 'dist'],
    [/gradlew\S*\s+[^\n]*assemble/, '**/build/outputs/apk/**/*.apk'],
    [/gradlew\S*\s+[^\n]*bundle/, '**/build/outputs/bundle/**/*.aab'],
    [/gradlew\S*\s+[^\n]*\bbuild\b/, '**/build/libs/*.jar'],
    [/\bmvn\b[^\n]*\b(package|verify|install)\b/, 'target/*.jar']
  ].filter(([test]) => test.test(text)).map(([, path]) => under(path));
  if (known.length) return { paths: known, sure: true };
  const usual = [
    [/\b(npm run|yarn( run)?|pnpm( run)?) build\b/, 'dist'],
    [/cargo build[^\n]*--release/, 'target/release'],
    [/dotnet (build|publish)[^\n]*(-c|--configuration) Release/, '**/bin/Release']
  ].filter(([test]) => test.test(text)).map(([, path]) => under(path));
  return { paths: usual, sure: false };
}

const BUILDER_TAKES = {
  upload: ['path', 'files'], release: ['files', 'release'], releasefiles: ['files', 'release'],
  pages: ['folder', 'folder'], s3: ['folder', 'folder'], gcs: ['folder', 'folder'], cfpages: ['folder', 'folder'], netlify: ['folder', 'folder'], azure: ['pack', 'folder'],
  ftp: ['local', 'ftp'], scp: ['source', 'scp'], signwin: ['files', 'signwin'], signmac: ['app', 'macapp'], signandroid: ['folder', 'apkdir'], play: ['files', 'play']
};

function builderPathKey(step) {
  return (BUILDER_TAKES[step.type] || [''])[0];
}

function builderShape(kind, before, paths) {
  const folders = paths.filter(path => !path.includes('*') && !/\.[A-Za-z0-9]{1,8}$/.test(path));
  if (kind === 'files') return paths;
  if (kind === 'release') return paths.map(path => (folders.includes(path) ? `${path}/**/*` : path));
  if (kind === 'folder') return folders.slice(0, 1);
  if (kind === 'ftp') return folders.slice(0, 1).map(path => `./${path}/`);
  if (kind === 'scp') return folders.slice(0, 1).map(path => `${path}/*`);
  if (kind === 'signwin') {
    if (before.type === 'tauri') return folders.map(path => `${path}/nsis/*.exe`);
    if (before.type === 'run') return folders.filter(path => /(^|\/)target\/release$/.test(path)).map(path => `${path}/*.exe`);
    return paths.filter(path => /\.exe$/.test(path));
  }
  if (kind === 'macapp') return before.type === 'tauri' ? folders.map(path => `${path}/macos/*.app`) : paths.filter(path => /\.app$/.test(path));
  if (kind === 'play') return paths.filter(path => /\.(aab|apk)$/.test(path));
  if (kind === 'apkdir') {
    if (before.type !== 'gradle') return [];
    const top = String(before.folder || '').trim().replace(/^\.\//, '').replace(/\/+$/, '');
    return [`${top && top !== '.' ? `${top}/` : ''}app/build/outputs/${/bundle/i.test(before.task || '') ? 'bundle' : 'apk'}/release`];
  }
  return [];
}

function builderBuilds(job, step) {
  const index = job.steps.indexOf(step);
  const kind = (BUILDER_TAKES[step.type] || ['', 'files'])[1];
  return job.steps.slice(0, Math.max(0, index)).map((before, at) => {
    const made = before.off ? { paths: [] } : builderMakes(before);
    const title = String(before.title || '').trim();
    const said = before.type === 'run' ? builderStepName(before) : before.type === 'download' ? `Fetch ${before.name || 'the builds'}` : BUILDER_NODES[before.type] || before.type;
    return { id: before.id, at: at + 1, name: `${at + 1}. ${title || said}`, paths: builderShape(kind, before, made.paths), sure: !!made.sure && kind !== 'apkdir' };
  }).filter(each => each.paths.length);
}

function builderFillPaths(doc) {
  for (const job of doc.jobs || []) {
    for (const step of job.steps || []) {
      const key = builderPathKey(step);
      if (!key) continue;
      const spec = BUILDER_MORE[step.type];
      const about = spec ? spec.fields.find(([name]) => name === key) : null;
      const usual = about && about[3] && about[3].def !== undefined ? String(about[3].def) : '';
      const many = ['upload', 'release', 'releasefiles'].includes(step.type);
      if (step.buildFrom === undefined) {
        const given = String(step[key] || '').trim();
        step.buildFrom = step.pathAuto === true ? 'all' : given && given !== usual ? 'own' : many && step.type !== 'upload' ? 'all' : 'near';
        for (const old of ['pathAuto', 'pathFrom', 'pathSure']) delete step[old];
      }
      if (step.buildFrom === 'own') continue;
      const builds = builderBuilds(job, step);
      if (!['near', 'all'].includes(step.buildFrom) && !builds.some(each => each.id === step.buildFrom)) {
        step.buildFrom = 'near';
        step.buildLost = true;
      }
      const chosen = step.buildFrom === 'all' ? builds : step.buildFrom === 'near' ? builds.slice(-1) : builds.filter(each => each.id === step.buildFrom);
      step[key] = [...new Set(chosen.flatMap(each => each.paths))].join('\n') || usual;
    }
  }
  return doc;
}

function builderBefore(doc, job) {
  const found = new Set();
  const visit = id => {
    const at = (doc.jobs || []).find(each => each.id === id);
    if (!at || found.has(id)) return;
    found.add(id);
    (at.needs || []).forEach(visit);
  };
  (job.needs || []).forEach(visit);
  return found;
}

function builderSaves(doc, job) {
  return (doc.jobs || []).filter(other => other !== job && !builderBefore(doc, other).has(job.id)).flatMap(other =>
    (other.steps || []).filter(step => step.type === 'upload' && !step.off).map(step => ({ name: String(step.name || 'build').trim(), job: other })));
}

function builderCron(on) {
  if (on.timerKind === 'cron') return String(on.cron || '').trim();
  const found = /^(\d{1,2}):(\d{2})$/.exec(on.timerTime || '');
  if (!found) return '';
  const local = new Date();
  local.setHours(Number(found[1]), Number(found[2]), 0, 0);
  const shift = local.getUTCDay() - local.getDay();
  const day = on.timerKind === 'weekly' ? String((((Number(on.timerDay) || 0) + shift) % 7 + 7) % 7) : '*';
  return `${local.getUTCMinutes()} ${local.getUTCHours()} * * ${day}`;
}

function builderStepName(step) {
  if (step.title && step.title.trim()) return step.title.trim();
  if (step.type === 'checkout') return 'Get the code';
  if (step.type === 'setup') return `Set up ${(BUILDER_LANGS[step.lang] || BUILDER_LANGS.node).name}`;
  if (step.type === 'run') {
    const first = step.file ? step.file : String(step.text || '').split('\n').map(line => line.trim()).find(Boolean) || 'commands';
    return `Run ${first.length > 50 ? `${first.slice(0, 47)}...` : first}`;
  }
  if (step.type === 'upload') return `Save ${step.name || 'the build'}`;
  if (step.type === 'release') return 'Make a release';
  if (step.type === 'webhook') return step.format === 'deploy' ? 'Call the deploy webhook' : 'Call a webhook';
  if (step.type === 'uses') return `Use ${step.action || 'an action'}`;
  if (BUILDER_MORE[step.type]) return BUILDER_MORE[step.type].name;
  return 'Custom step';
}

function builderCommon(step) {
  const lines = [];
  if (step.off) lines.push('if: ${{ false }}');
  else if (step.when === 'always') lines.push('if: ${{ always() }}');
  else if (step.when === 'failed') lines.push('if: ${{ failure() }}');
  else if (step.when === 'branch' && String(step.whenValue || '').trim()) lines.push(`if: \${{ github.ref_name == '${String(step.whenValue).trim().replace(/'/g, "''")}' }}`);
  else if (step.when === 'input' && String(step.whenValue || '').trim()) lines.push(`if: \${{ inputs.${String(step.whenValue).trim()} }}`);
  else if (step.when === 'custom' && String(step.whenValue || '').trim()) lines.push(`if: \${{ ${String(step.whenValue).trim().replace(/^\$\{\{\s*|\s*\}\}$/g, '')} }}`);
  if (step.onFail === 'continue') lines.push('continue-on-error: true');
  return lines;
}

function builderItem(lines) {
  return lines.map((line, at) => (at === 0 ? `- ${line}` : line ? `  ${line}` : ''));
}

function builderSteps(step) {
  const name = `name: ${builderQuote(builderStepName(step))}`;
  const common = builderCommon(step);
  if (BUILDER_MORE[step.type]) {
    const made = BUILDER_MORE[step.type].make(step);
    return made.map((each, at) => {
      const label = `name: ${builderQuote(made.length === 1 && step.title && step.title.trim() ? step.title.trim() : each.name)}`;
      let shared = common;
      if (each.own) shared = step.off ? ['if: ${{ false }}'] : common.filter(line => !line.startsWith('if:'));
      else if (each.always && !common.some(line => line.startsWith('if:'))) shared = ['if: ${{ always() }}', ...common];
      const lines = each.own && step.off ? each.lines.filter(line => !line.startsWith('if:')) : each.lines;
      return builderItem([at === 0 || made.length > 1 ? label : name, ...shared, ...lines]);
    });
  }
  if (step.type === 'checkout') {
    const withs = [];
    if (step.history) withs.push('  fetch-depth: 0');
    if (step.submodules) withs.push('  submodules: recursive');
    return [builderItem([name, ...common, 'uses: actions/checkout@v4', ...(withs.length ? ['with:', ...withs] : [])])];
  }
  if (step.type === 'setup') {
    const lang = BUILDER_LANGS[step.lang] ? step.lang : 'node';
    const version = String(step.version || '').trim() || BUILDER_LANGS[lang].version;
    const file = String(step.versionFile || '').trim();
    const steps = [];
    if (lang === 'node') {
      if (step.manager === 'pnpm') steps.push(builderItem(['name: "Set up pnpm"', ...common, 'uses: pnpm/action-setup@v4', 'with:', '  version: latest']));
      const withs = [file ? `  node-version-file: ${builderQuote(file)}` : `  node-version: ${builderQuote(version)}`];
      if (step.cache) withs.push(`  cache: ${builderQuote(step.manager || 'npm')}`);
      steps.push(builderItem([name, ...common, 'uses: actions/setup-node@v4', 'with:', ...withs]));
    } else if (lang === 'python') {
      const withs = [file ? `  python-version-file: ${builderQuote(file)}` : `  python-version: ${builderQuote(version)}`];
      if (step.cache) withs.push('  cache: "pip"');
      steps.push(builderItem([name, ...common, 'uses: actions/setup-python@v5', 'with:', ...withs]));
    } else if (lang === 'java') {
      const withs = ['  distribution: "temurin"', `  java-version: ${builderQuote(version)}`];
      if (step.cache) withs.push(`  cache: ${builderQuote(step.manager === 'maven' ? 'maven' : 'gradle')}`);
      steps.push(builderItem([name, ...common, 'uses: actions/setup-java@v4', 'with:', ...withs]));
    } else if (lang === 'dotnet') {
      steps.push(builderItem([name, ...common, 'uses: actions/setup-dotnet@v4', 'with:', file ? `  global-json-file: ${builderQuote(file)}` : `  dotnet-version: ${builderQuote(version)}`]));
    } else if (lang === 'go') {
      const withs = [file ? `  go-version-file: ${builderQuote(file)}` : `  go-version: ${builderQuote(version)}`];
      if (!step.cache) withs.push('  cache: false');
      steps.push(builderItem([name, ...common, 'uses: actions/setup-go@v5', 'with:', ...withs]));
    } else if (lang === 'rust') {
      steps.push(builderItem([name, ...common, 'uses: dtolnay/rust-toolchain@master', 'with:', `  toolchain: ${builderQuote(version)}`]));
      if (step.cache) steps.push(builderItem(['name: "Keep the Rust build between runs"', ...common, 'uses: Swatinem/rust-cache@v2']));
    } else if (lang === 'ruby') {
      const withs = file ? [] : [`  ruby-version: ${builderQuote(version)}`];
      if (step.cache) withs.push('  bundler-cache: true');
      steps.push(builderItem([name, ...common, 'uses: ruby/setup-ruby@v1', ...(withs.length ? ['with:', ...withs] : [])]));
    } else if (lang === 'php') {
      steps.push(builderItem([name, ...common, 'uses: shivammathur/setup-php@v2', 'with:', `  php-version: ${builderQuote(version)}`]));
    } else {
      const withs = [`  channel: ${builderQuote(version === 'stable' || version === 'beta' ? version : 'stable')}`];
      if (version !== 'stable' && version !== 'beta') withs.push(`  flutter-version: ${builderQuote(version)}`);
      if (step.cache) withs.push('  cache: true');
      steps.push(builderItem([name, ...common, 'uses: subosito/flutter-action@v2', 'with:', ...withs]));
    }
    return steps;
  }
  if (step.type === 'run') {
    const shell = step.shell === 'pwsh' || step.shell === 'python' ? step.shell : 'bash';
    const folder = String(step.folder || '').trim();
    const file = String(step.file || '').trim();
    const text = file ? (shell === 'python' ? `import runpy\nrunpy.run_path(${JSON.stringify(file)}, run_name="__main__")` : shell === 'pwsh' ? `& ${JSON.stringify(file.startsWith('.') || file.startsWith('/') ? file : `./${file}`)}` : `bash ${JSON.stringify(file)}`) : step.text;
    return [builderItem([name, ...common, `shell: ${shell}`, ...(folder ? [`working-directory: ${builderQuote(folder)}`] : []), ...builderBlock('run', text)])];
  }
  if (step.type === 'upload') {
    const paths = builderList(step.path);
    const days = Math.min(90, Math.max(1, parseInt(step.days, 10) || 14));
    return [builderItem([name, ...common, 'uses: actions/upload-artifact@v4', 'with:', `  name: ${builderQuote(step.name || 'build')}`, ...(paths.length > 1 ? ['  path: |', ...paths.map(path => `    ${path}`)] : [`  path: ${builderQuote(paths[0] || '')}`]), `  retention-days: ${days}`, '  if-no-files-found: error'])];
  }
  if (step.type === 'release') {
    const files = builderList(step.files);
    return [builderItem([name, ...common, 'uses: softprops/action-gh-release@v2', 'with:', `  tag_name: ${builderQuote(step.tag || 'v${{ github.run_number }}')}`, ...(String(step.releaseName || '').trim() ? [`  name: ${builderQuote(step.releaseName.trim())}`] : []), ...(files.length ? ['  files: |', ...files.map(file => `    ${file}`)] : []), `  prerelease: ${step.prerelease ? 'true' : 'false'}`, '  generate_release_notes: true'])];
  }
  if (step.type === 'webhook') {
    const address = step.from === 'text' ? builderQuote(step.url || '') : builderSecret(step.secret || 'WEBHOOK_URL');
    if (step.format === 'deploy') {
      const token = String(step.token || '').trim();
      return [builderItem([name, ...common, 'shell: bash', 'env:', `  HOOK_URL: ${address}`, ...(token ? [`  HOOK_TOKEN: ${builderSecret(token)}`] : []), 'run: |', `  curl -sS --fail-with-body ${token ? '-H "Authorization: Bearer $HOOK_TOKEN" ' : ''}"$HOOK_URL"`])];
    }
    const message = String(step.message || '').trim() || '${{ github.workflow }} in ${{ github.repository }}: ${{ job.status }}';
    const body = step.format === 'slack' || step.format === 'teams' ? { text: message } : step.format === 'discord' ? { content: message } : { title: '${{ github.workflow }}', text: message, repository: '${{ github.repository }}', run: '${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}' };
    return [builderItem([name, ...common, 'shell: bash', 'env:', `  HOOK_URL: ${address}`, `  HOOK_BODY: ${builderQuote(JSON.stringify(body))}`, 'run: |', '  curl -sS --fail-with-body -X POST -H "Content-Type: application/json" -d "$HOOK_BODY" "$HOOK_URL"'])];
  }
  if (step.type === 'uses') {
    const withs = (step.with || []).filter(pair => String(pair.key || '').trim());
    return [builderItem([name, ...common, `uses: ${String(step.action || '').trim()}`, ...(withs.length ? ['with:', ...withs.map(pair => `  ${pair.key.trim()}: ${builderQuote(pair.value)}`)] : [])])];
  }
  const raw = String(step.text || '').replace(/\r\n/g, '\n').replace(/\t/g, '  ').replace(/\s+$/, '').split('\n');
  const dent = Math.min(...raw.filter(line => line.trim()).map(line => line.match(/^ */)[0].length), 99);
  const lines = raw.map(line => line.slice(Math.min(dent, line.length)));
  return [lines[0] && lines[0].startsWith('- ') ? lines : builderItem(lines)];
}

function builderUpgrade(doc) {
  if (!Array.isArray(doc.jobs)) {
    doc.jobs = [{ id: 'job1', key: 'build', name: '', machine: doc.machine || 'ubuntu-latest', minutes: doc.minutes || 30, needs: [], matrix: [], steps: doc.steps || [] }];
    delete doc.steps;
    delete doc.machine;
    delete doc.minutes;
  }
  doc.on = doc.on || {};
  doc.env = doc.env || [];
  doc.copies = doc.copies || [];
  for (const job of doc.jobs) {
    job.needs = job.needs || [];
    job.matrix = job.matrix || [];
    job.steps = job.steps || [];
  }
  return doc;
}

function builderAllSteps(doc) {
  return (doc.jobs || []).flatMap(job => job.steps || []);
}

function builderSecrets(doc) {
  const found = new Set();
  for (const item of doc.env || []) if (item.from === 'secret' && item.value) found.add(item.value);
  for (const step of builderAllSteps(doc)) {
    if (step.type === 'webhook') {
      if (step.from !== 'text') found.add(step.secret || 'WEBHOOK_URL');
      if (step.format === 'deploy' && step.token) found.add(step.token);
    }
    const spec = BUILDER_MORE[step.type];
    for (const [key, , kind, more] of spec ? spec.fields : []) {
      if (kind !== 'secret') continue;
      if (more && more.show && !more.show(step)) continue;
      if (step[key]) found.add(step[key]);
    }
  }
  const text = JSON.stringify(doc);
  for (const match of text.matchAll(/secrets\.([A-Za-z_][A-Za-z0-9_]*)/g)) if (match[1] !== 'GITHUB_TOKEN') found.add(match[1]);
  return [...found].sort();
}

function builderPerms(doc) {
  const found = new Map([['contents', 'read']]);
  const add = line => {
    const [name, level] = line.split(':').map(part => part.trim());
    if (found.get(name) !== 'write') found.set(name, level);
  };
  if (doc.write) add('contents: write');
  for (const step of builderAllSteps(doc)) {
    if (step.off) continue;
    if (step.type === 'release') add('contents: write');
    const spec = BUILDER_MORE[step.type];
    const perms = spec && spec.perms ? (typeof spec.perms === 'function' ? spec.perms(step) : spec.perms) : [];
    perms.forEach(add);
  }
  return [...found.entries()].map(([name, level]) => `  ${name}: ${level}`);
}

function builderJobKey(job, at, jobs) {
  let key = builderSlug(job.key || job.name || (at === 0 ? 'build' : `job-${at + 1}`)).replace(/^[^a-z_]+/, '') || `job-${at + 1}`;
  const taken = jobs.slice(0, at).map((other, index) => builderJobKey(other, index, jobs));
  let n = 2;
  const base = key;
  while (taken.includes(key)) key = `${base}-${n++}`;
  return key;
}

function builderCheck(doc) {
  if (!String(doc.name || '').trim()) return 'Give the action a name.';
  if (!/^[\w.-]+\.ya?ml$/i.test(doc.file || '')) return 'The file name must end in .yml and use only letters, numbers, dots, dashes and underscores.';
  const on = doc.on || {};
  if (!on.manual && !on.push && !on.pr && !on.timer && !on.release && !on.tags && !on.after && !on.called && !String(on.extra || '').trim()) return 'Tick at least one way for the action to start.';
  if (on.timer && !builderCron(on)) return 'Set the time for the timer.';
  if (on.timer && on.timerKind === 'cron' && builderCron(on).split(/\s+/).length !== 5) return 'A cron line has five parts, such as 0 6 * * 1.';
  if (on.after && !builderList(on.afterNames).length) return 'Name the action this one waits for.';
  for (const input of on.manual ? on.inputs || [] : []) {
    if (!/^[A-Za-z_][\w-]*$/.test(input.name || '')) return 'Each option needs a short name with no spaces, such as version.';
    if (input.kind === 'choice' && !builderList(input.options).length) return `Give the option "${input.name}" at least one choice.`;
  }
  const jobs = doc.jobs || [];
  if (!jobs.length) return 'Add at least one job.';
  const saved = new Map();
  for (const [index, job] of jobs.entries()) {
    const said = jobs.length > 1 ? `Job ${index + 1}${job.name ? ` (${job.name})` : ''}: ` : '';
    if (!(job.steps || []).length) return `${said}Add at least one step.`;
    if (job.machine === '@self' && !builderList(job.labels).length && false) return `${said}Name the runner's labels.`;
    for (const part of job.matrix || []) {
      if (!/^[A-Za-z_][\w-]*$/.test(part.name || '')) return `${said}Each list of versions needs a short name with no spaces, such as node.`;
      if (!builderList(part.values).length) return `${said}Give the list "${part.name}" at least one value.`;
    }
    for (const [at, step] of job.steps.entries()) {
      const where = `${said}Step ${at + 1} (${BUILDER_NODES[step.type] || step.type})`;
      if (step.type === 'run' && !String(step.file || '').trim() && !String(step.text || '').trim()) return `${where} has no commands.`;
      if (step.type === 'upload' && !builderList(step.path).length) return `${where} needs the folder or file to save.`;
      if (step.type === 'download' && !step.off && jobs.length > 1) {
        const wanted = String(step.name || '').trim();
        const saves = builderSaves(doc, job).filter(each => !wanted || each.name === wanted);
        const ready = builderBefore(doc, job);
        if (saves.length && !saves.some(each => ready.has(each.job.id))) return `${where} fetches a build from ${saves[0].job.name || 'another job'}, so this job must wait for it. Tick it under "Wait for these jobs to finish first".`;
      }
      if (step.type === 'upload' && !step.off) {
        const name = String(step.name || 'build').trim();
        const lists = (job.matrix || []).filter(part => part.name && builderList(part.values).length > 1);
        const loose = lists.find(part => !name.includes(`matrix.${part.name}`));
        if (loose) return `${where}: this job runs once for each "${loose.name}", and each run needs its own build name. Add \${{ matrix.${loose.name} }} to the name.`;
        if (saved.has(name)) return `${where} saves a build named "${name}", and so does ${saved.get(name)}. Give each one its own name.`;
        saved.set(name, where);
      }
      if (step.type === 'uses' && !/^[\w.-]+\/[\w./-]+@[\w./-]+$/.test(String(step.action || '').trim()) && !/^\.\//.test(String(step.action || '').trim())) return `${where} needs the action as owner/name@version, such as actions/cache@v4.`;
      if (step.type === 'webhook' && step.from === 'text' && !/^https:\/\//.test(step.url || '')) return `${where} needs an address that starts with https://.`;
      if (step.type === 'webhook' && step.from !== 'text' && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(step.secret || 'WEBHOOK_URL')) return `${where} needs the name of the secret that holds the address.`;
      if (step.type === 'yaml' && !String(step.text || '').trim()) return `${where} is empty.`;
      if (['branch', 'input', 'custom'].includes(step.when) && !String(step.whenValue || '').trim()) return `${where}: say what "Run this step" depends on.`;
      const spec = BUILDER_MORE[step.type];
      for (const [key, label, kind, more] of spec ? spec.fields : []) {
        if (more && more.show && !more.show(step)) continue;
        const value = step[key];
        if (more && more.need && !String(value === undefined || value === null ? '' : value).trim()) return `${where} needs: ${label}.`;
        if (kind === 'secret' && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(String(value || ''))) return `${where} needs a secret name for: ${label}.`;
      }
    }
  }
  for (const item of doc.env || []) {
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(item.name || '')) return 'Each secret or setting needs a name made of letters, numbers and underscores.';
    if (item.from !== 'text' && !/^[A-Za-z_][A-Za-z0-9_]*$/.test(item.value || '')) return `Choose which ${item.from === 'variable' ? 'variable' : 'secret'} ${item.name} comes from.`;
  }
  return '';
}

function builderRawLines(text, indent) {
  const raw = String(text || '').replace(/\r\n/g, '\n').replace(/\t/g, '  ').replace(/\s+$/, '').split('\n').filter((line, at, all) => line.trim() || at < all.length);
  if (!raw.some(line => line.trim())) return [];
  const dent = Math.min(...raw.filter(line => line.trim()).map(line => line.match(/^ */)[0].length));
  return raw.map(line => (line.trim() ? `${' '.repeat(indent)}${line.slice(dent)}` : ''));
}

function builderCompile(doc) {
  builderUpgrade(doc);
  const on = doc.on || {};
  const out = [];
  const packed = btoa(unescape(encodeURIComponent(JSON.stringify(doc))));
  out.push(`# aemu:builder 2 ${doc.id}`);
  out.push(`# aemu:doc ${packed}`);
  out.push(`name: ${builderQuote(String(doc.name).trim())}`);
  out.push('');
  out.push('on:');
  if (on.manual) {
    const inputs = on.inputs || [];
    out.push(inputs.length ? '  workflow_dispatch:' : '  workflow_dispatch: {}');
    if (inputs.length) out.push('    inputs:');
    for (const input of inputs) {
      out.push(`      ${input.name}:`);
      out.push(`        description: ${builderQuote(input.about || input.name)}`);
      if (input.kind === 'tick') {
        out.push('        type: boolean', `        default: ${input.value === true || input.value === 'true' ? 'true' : 'false'}`);
      } else if (input.kind === 'choice') {
        const options = builderList(input.options);
        out.push('        type: choice', `        default: ${builderQuote(options.includes(input.value) ? input.value : options[0])}`, '        options:', ...options.map(option => `          - ${builderQuote(option)}`));
      } else {
        out.push('        type: string', `        default: ${builderQuote(input.value || '')}`);
      }
    }
  }
  const branches = on.push ? builderList(on.pushBranches) : [];
  const paths = on.push ? builderList(on.pushPaths) : [];
  const tags = on.tags ? builderList(on.tagNames) : [];
  if (on.push || on.tags) {
    const lines = [];
    if (on.push && branches.length) lines.push('    branches:', ...branches.map(branch => `      - ${builderQuote(branch)}`));
    else if (on.push && on.tags) lines.push('    branches:', '      - "**"');
    if (on.tags) lines.push('    tags:', ...(tags.length ? tags : ['*']).map(tag => `      - ${builderQuote(tag)}`));
    else if (on.push && !branches.length && paths.length) lines.push('    branches:', '      - "**"');
    if (paths.length) lines.push('    paths:', ...paths.map(path => `      - ${builderQuote(path)}`));
    out.push(lines.length ? '  push:' : '  push: {}', ...lines);
  }
  if (on.pr) out.push('  pull_request: {}');
  if (on.timer) out.push('  schedule:', `    - cron: ${builderQuote(builderCron(on))}`);
  if (on.release) out.push('  release:', '    types: [published]');
  if (on.after) {
    out.push('  workflow_run:', '    workflows:', ...builderList(on.afterNames).map(name => `      - ${builderQuote(name)}`), '    types: [completed]');
  }
  if (on.called) out.push('  workflow_call: {}');
  out.push(...builderRawLines(on.extra, 2));
  out.push('');
  if (String(doc.rawPermissions || '').trim()) out.push('permissions:', ...builderRawLines(doc.rawPermissions, 2));
  else out.push('permissions:', ...builderPerms(doc));
  out.push('');
  const top = builderRawLines(doc.extraTop, 0);
  if (top.length) out.push(...top, '');
  const env = doc.env || [];
  if (env.length) {
    out.push('env:');
    for (const item of env) {
      const value = item.from === 'secret' ? builderSecret(item.value) : item.from === 'variable' ? `\${{ vars.${item.value} }}` : builderQuote(item.value);
      out.push(`  ${item.name}: ${value}`);
    }
    out.push('');
  }
  out.push('jobs:');
  const jobs = doc.jobs;
  const keys = jobs.map((job, at) => builderJobKey(job, at, jobs));
  jobs.forEach((job, at) => {
    const key = keys[at];
    out.push(`  # aemu:job ${job.id}`);
    out.push(`  ${key}:`);
    if (String(job.name || '').trim()) out.push(`    name: ${builderQuote(job.name.trim())}`);
    const needs = (job.needs || []).map(id => keys[jobs.findIndex(other => other.id === id)]).filter(Boolean);
    if (needs.length) out.push(`    needs: [${needs.join(', ')}]`);
    if (on.after && on.afterResult && on.afterResult !== 'any' && at === 0) out.push(`    if: \${{ github.event.workflow_run.conclusion == '${on.afterResult}' }}`);
    const matrix = (job.matrix || []).filter(part => builderList(part.values).length);
    const machines = matrix.find(part => part.name === 'os');
    if (job.machine === '@self') out.push(`    runs-on: [self-hosted${builderList(job.labels).map(label => `, ${label}`).join('')}]`);
    else if (job.machine === '@matrix' && machines) out.push('    runs-on: ${{ matrix.os }}');
    else if (job.machine === '@raw' && String(job.machineRaw || '').trim()) out.push(`    runs-on: ${job.machineRaw.trim()}`);
    else out.push(`    runs-on: ${builderQuote(job.machine === '@matrix' || job.machine === '@raw' ? 'ubuntu-latest' : job.machine || 'ubuntu-latest')}`);
    out.push(`    timeout-minutes: ${Math.min(360, Math.max(1, parseInt(job.minutes, 10) || 30))}`);
    if (String(job.environment || '').trim()) out.push(`    environment: ${builderQuote(job.environment.trim())}`);
    if (matrix.length) {
      out.push('    strategy:', `      fail-fast: ${job.failFast ? 'true' : 'false'}`, '      matrix:');
      for (const part of matrix) out.push(`        ${part.name}: [${builderList(part.values).map(builderQuote).join(', ')}]`);
    }
    out.push(...builderRawLines(job.extra, 4));
    out.push('    steps:');
    for (const step of job.steps) {
      const lines = builderSteps(step).flat();
      out.push(`      # aemu:node ${step.type} ${step.id} ${builderHash(lines.join('\n'))}`);
      for (const line of lines) out.push(line ? `      ${line}` : '');
    }
    out.push('');
  });
  return out.join('\n').replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '') + '\n';
}

function builderRead(text) {
  const lines = String(text || '').replace(/\r\n/g, '\n').split('\n');
  const packed = lines.find(line => line.startsWith('# aemu:doc '));
  if (!packed) return null;
  let doc;
  try {
    doc = JSON.parse(decodeURIComponent(escape(atob(packed.slice('# aemu:doc '.length).trim()))));
  } catch (error) {
    return null;
  }
  builderUpgrade(doc);
  const steps = new Map(builderAllSteps(doc).map(step => [step.id, step]));
  const edited = [];
  const seen = new Set();
  for (let at = 0; at < lines.length; at++) {
    const found = /^ {6}# aemu:node (\S+) (\S+) ([0-9a-f]{8})$/.exec(lines[at]);
    if (!found) continue;
    const block = [];
    for (let next = at + 1; next < lines.length; next++) {
      const line = lines[next];
      if (/^ {6}# aemu:node /.test(line) || /^ {2}# aemu:job /.test(line)) break;
      if (line.trim() && !line.startsWith('      ')) break;
      block.push(line.startsWith('      ') ? line.slice(6) : '');
    }
    while (block.length && !block[block.length - 1].trim()) block.pop();
    seen.add(found[2]);
    const step = steps.get(found[2]);
    if (!step) continue;
    if (builderHash(block.join('\n')) !== found[3]) {
      edited.push(found[2]);
      const kept = { id: step.id, type: 'yaml', title: '', when: 'ok', onFail: 'stop', off: false, collapsed: false, text: block.join('\n'), was: step.type };
      for (const key of Object.keys(step)) delete step[key];
      Object.assign(step, kept);
    }
  }
  let changed = false;
  try {
    const again = builderCompile(JSON.parse(JSON.stringify(doc)));
    const strip = value => value.split('\n').filter(line => !line.startsWith('# aemu:doc ') && !/# aemu:node /.test(line)).join('\n').trim();
    changed = strip(again) !== strip(lines.join('\n'));
  } catch (error) {
    changed = true;
  }
  return { doc, edited, changed };
}

if (typeof module !== 'undefined') module.exports = { builderCompile, builderCheck, builderSecrets, builderSlug, builderCron, builderRead, builderUpgrade, builderSteps, builderHash, builderFillPaths, builderBuilds, builderBefore, builderSaves, BUILDER_LANGS, BUILDER_NODES, BUILDER_MORE, BUILDER_GROUPS, BUILDER_GROUP_OF };
