const fs = require('fs');

const code = fs.readFileSync('frontend/app.js', 'utf8');

try {
  new Function(code);
  console.log('✓ 语法正确');
} catch (e) {
  console.log('✗ 语法错误:', e.message);
  process.exit(1);
}

const mockDOM = `
global.document = {
  querySelector: () => ({
    addEventListener: () => {},
    value: '',
    checked: false,
    reset: () => {},
    elements: { temperatureCelsius: { value: '8.5' }, approvedAmount: { value: '100' }, handlerNote: { value: 'test' } },
    replaceChildren: () => {},
    append: () => {},
    classList: { add: () => {}, remove: () => {}, contains: () => false },
    setAttribute: () => {},
    dataset: {},
    content: { firstElementChild: { cloneNode: () => ({ querySelector: () => ({}) }) } },
  }),
  createElement: () => ({ textContent: '', className: '', append: () => {} }),
};
global.window = { history: { replaceState: () => {} }, addEventListener: () => {}, location: { search: '' } };
global.fetch = async () => ({ ok: true, json: async () => [] });
global.FormData = class { get() { return ''; } };
`;

try {
  eval(mockDOM + code);
  console.log('✓ 运行时初始化成功');
  
  console.log('\n=== 测试金额校验函数 ===');
  
  const validRequestTests = [
    { input: '100', expected: true },
    { input: '0.01', expected: true },
    { input: '100000', expected: true },
    { input: '0', expected: false },
    { input: '100001', expected: false },
    { input: '123.456', expected: false },
    { input: 'abc', expected: false },
    { input: '', expected: false },
    { input: null, expected: false },
  ];
  
  console.log('\nvalidateRequestedAmount:');
  for (const t of validRequestTests) {
    const result = validateRequestedAmount(t.input);
    const pass = result.valid === t.expected ? '✓' : '✗';
    console.log(`  ${pass} ${JSON.stringify(t.input)}: valid=${result.valid}${result.error ? ' - ' + result.error : ''}`);
  }
  
  console.log('\nvalidateApprovedAmount:');
  const validApprovedTests = [
    { input: '50', req: 100, expected: true },
    { input: '0', req: 100, expected: true },
    { input: '150', req: 100, expected: false },
    { input: '-10', req: 100, expected: false },
    { input: '123.456', req: 100, expected: false },
  ];
  
  for (const t of validApprovedTests) {
    const result = validateApprovedAmount(t.input, t.req);
    const pass = result.valid === t.expected ? '✓' : '✗';
    console.log(`  ${pass} ${JSON.stringify(t.input)} (申诉=${t.req}): valid=${result.valid}${result.error ? ' - ' + result.error : ''}`);
  }
  
  console.log('\n=== 所有测试完成 ===');
  
} catch (e) {
  console.log('✗ 运行时错误:', e.message);
  console.log('  堆栈:', e.stack);
  process.exit(1);
}
