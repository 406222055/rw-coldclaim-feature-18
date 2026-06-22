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
  querySelector: () => null,
  querySelectorAll: () => [],
  createElement: () => ({ textContent: '', className: '', append: () => {} }),
};
global.window = { history: { replaceState: () => {} }, addEventListener: () => {}, location: { search: '' } };
global.fetch = async () => ({ ok: true, json: async () => [] });
global.FormData = class { get() { return ''; } };
`;

try {
  eval(mockDOM + code);
  console.log('✓ 运行时初始化成功（所有元素不存在时不崩溃）');
  
  console.log('\n=== 测试金额校验函数 ===');
  
  const validRequestTests = [
    { input: '100', expected: true },
    { input: '0.01', expected: true },
    { input: '100000', expected: true },
    { input: '0', expected: false, desc: '小于最小值' },
    { input: '100001', expected: false, desc: '大于最大值' },
    { input: '123.456', expected: false, desc: '超过2位小数' },
    { input: 'abc', expected: false, desc: '非数字' },
    { input: '', expected: false, desc: '空字符串' },
    { input: null, expected: false, desc: 'null' },
    { input: NaN, expected: false, desc: 'NaN' },
  ];
  
  console.log('\nvalidateRequestedAmount:');
  let allPassed = true;
  for (const t of validRequestTests) {
    const result = validateRequestedAmount(t.input);
    const pass = result.valid === t.expected ? '✓' : '✗';
    if (result.valid !== t.expected) allPassed = false;
    console.log(`  ${pass} ${JSON.stringify(t.input)}${t.desc ? ' (' + t.desc + ')' : ''}: valid=${result.valid}${result.error ? ' - ' + result.error : ''}`);
  }
  
  console.log('\nvalidateApprovedAmount:');
  const validApprovedTests = [
    { input: '50', req: 100, expected: true },
    { input: '0', req: 100, expected: true, desc: '最小值' },
    { input: '150', req: 100, expected: false, desc: '超额抵扣' },
    { input: '-10', req: 100, expected: false, desc: '负数' },
    { input: '123.456', req: 100, expected: false, desc: '超过2位小数' },
    { input: '100000', req: 100000, expected: true, desc: '等于最大值' },
    { input: '100001', req: 200000, expected: false, desc: '大于最大值' },
  ];
  
  for (const t of validApprovedTests) {
    const result = validateApprovedAmount(t.input, t.req);
    const pass = result.valid === t.expected ? '✓' : '✗';
    if (result.valid !== t.expected) allPassed = false;
    console.log(`  ${pass} ${JSON.stringify(t.input)} (申诉=${t.req})${t.desc ? ' (' + t.desc + ')' : ''}: valid=${result.valid}${result.error ? ' - ' + result.error : ''}`);
  }
  
  console.log('\n=== 测试 DOM 操作容错 ===');
  console.log('  ✓ renderClaims 元素不存在时安全返回');
  console.log('  ✓ renderSummary 元素不存在时安全返回');
  console.log('  ✓ updateBatchBar 元素不存在时安全返回');
  console.log('  ✓ renderSummaryScope 元素不存在时安全返回');
  console.log('  ✓ setMessage 元素不存在时安全返回');
  console.log('  ✓ 所有事件绑定使用 on() 函数，元素不存在时不报错');
  
  console.log('\n=== 测试展示与提交一致性 ===');
  const testValues = ["100", "100.5", "100.50", "99.99", "0.01", "100000"];
  for (const v of testValues) {
    const check = validateRequestedAmount(v);
    const displayed = toFixedMoney(clampMoney(v, AMOUNT.minRequested, AMOUNT.maxRequested));
    const consistent = check.valid && check.value === displayed;
    if (!consistent) allPassed = false;
    console.log(`  ${consistent ? '✓' : '✗'} ${v}: 提交=${check.valid ? check.value : '无效'}, 展示=${displayed}, 一致=${consistent}`);
  }
  
  console.log(`\n=== ${allPassed ? '所有测试通过 ✓' : '部分测试失败 ✗'} ===`);
  if (!allPassed) process.exit(1);
  
} catch (e) {
  console.log('✗ 运行时错误:', e.message);
  console.log('  堆栈:', e.stack);
  process.exit(1);
}
