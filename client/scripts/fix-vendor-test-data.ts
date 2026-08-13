/**
 * 修复 constants.ts 中的 vendor 测试数据
 * 将硬编码的 'STUDIO' 和 'ONSITE' 替换为实际的 UUID
 *
 * 运行方式：
 * 1. 启动后端服务器
 * 2. 运行此脚本：ts-node client/scripts/fix-vendor-test-data.ts
 */

import api from '../src/shared/api/client';

async function fixVendorTestData() {
  console.log('🔧 开始修复 vendor 测试数据...\n');

  try {
    // 1. 获取 vendor type categories
    console.log('📋 步骤 1: 获取 VENDOR_TYPE 分类...');
    const basicCategories = await api.categories.basic.getAll();
    const vendorTypes = basicCategories.filter(cat => cat.domain === 'VENDOR_TYPE');

    if (vendorTypes.length === 0) {
      console.error('❌ 错误：没有找到 VENDOR_TYPE 分类数据！');
      console.log('   请先在数据库中创建 VENDOR_TYPE 分类。');
      return;
    }

    console.log('✅ 找到的 vendor types:');
    const codeToIdMap: Record<string, string> = {};
    vendorTypes.forEach(vt => {
      console.log(`   - ${vt.code}: ${vt.name} (ID: ${vt.id})`);
      codeToIdMap[vt.code] = vt.id;
    });

    // 2. 生成替换后的代码
    console.log('\n📋 步骤 2: 生成修复后的代码...');

    const studioId = codeToIdMap['STUDIO'];
    const onsiteId = codeToIdMap['ONSITE'];

    if (!studioId || !onsiteId) {
      console.error('❌ 错误：缺少必要的 vendor type！');
      console.log(`   STUDIO ID: ${studioId || '未找到'}`);
      console.log(`   ONSITE ID: ${onsiteId || '未找到'}`);
      return;
    }

    console.log('\n✅ 使用的 UUID:');
    console.log(`   STUDIO = "${studioId}"`);
    console.log(`   ONSITE = "${onsiteId}"`);

    console.log('\n📝 请手动更新 client/constants.ts 文件：');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('在文件顶部添加常量：\n');
    console.log(`// Vendor Type IDs from basic_categories`);
    console.log(`const VENDOR_TYPE_STUDIO = '${studioId}';`);
    console.log(`const VENDOR_TYPE_ONSITE = '${onsiteId}';`);
    console.log('\n然后替换所有的硬编码：\n');
    console.log(`vendorTypeId: 'STUDIO'  →  vendorTypeId: VENDOR_TYPE_STUDIO`);
    console.log(`vendorTypeId: 'ONSITE'  →  vendorTypeId: VENDOR_TYPE_ONSITE`);
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

    console.log('\n或者使用以下查找替换命令：');
    console.log(`1. 查找: vendorTypeId: 'STUDIO'`);
    console.log(`   替换: vendorTypeId: '${studioId}'`);
    console.log(`2. 查找: vendorTypeId: 'ONSITE'`);
    console.log(`   替换: vendorTypeId: '${onsiteId}'`);

  } catch (error) {
    console.error('\n❌ 错误:', error);
    console.log('\n💡 提示：请确保后端服务器正在运行（http://localhost:8000）');
  }
}

fixVendorTestData();
