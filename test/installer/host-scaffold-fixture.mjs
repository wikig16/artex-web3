// Independent fixed input/output transcribed from ARTEX fsCreateSkill's builder
// and yamlScalar (server_mgmt.go:1329-1349,1426-1430). No live API was called.
// Neither the mock nor this fixture imports the installer's scaffoldSkill.
export const HOST_PAYLOAD = Object.freeze({
  name: 'web3-url-workflow',
  description: 'Guide: it\'s "safe", #1',
  license: 'MIT',
  compatibility: 'Node.js >=24',
  mcps: ['web3_lazy'],
  instructions: '# Instructions\n\nKeep raw: \' and "quoted".\nSecond line.\n',
});
export const HOST_OUTPUT = '---\n'
  + 'name: web3-url-workflow\n'
  + 'description: \'Guide: it\'\'s "safe", #1\'\n'
  + 'license: MIT\n'
  + 'compatibility: \'Node.js >=24\'\n'
  + 'mcps: web3_lazy\n'
  + '---\n'
  + '# Instructions\n\nKeep raw: \' and "quoted".\nSecond line.\n';

// server_mgmt.go:1004-1017: every value except the empty string is masked.
export function maskHostEnv(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).map(([key, text]) => [key, text === '' ? '' : '••••••••']));
}

// Separate source-derived Go builder projection, used only by the HTTP mock.
export function renderHostScaffold(body) {
  function yaml(value) {
    const forbidden = ':#{}[]&*!|>\'"%@\x60,\n';
    const plain = value !== '' && ![...value].some(char => forbidden.includes(char)) && !value.startsWith(' ') && !value.endsWith(' ');
    return plain ? value : "'" + value.split("'").join("''") + "'";
  }
  let text = '---\nname: ' + yaml(body.name) + '\ndescription: ' + yaml(body.description) + '\n';
  if (body.license !== '') text += 'license: ' + yaml(body.license) + '\n';
  if (body.compatibility !== '') text += 'compatibility: ' + yaml(body.compatibility) + '\n';
  const mcps = (body.mcps || []).map(value => value.trim()).filter(Boolean);
  if (mcps.length) text += 'mcps: ' + mcps.map(yaml).join(', ') + '\n';
  return text + '---\n' + body.instructions;
}
