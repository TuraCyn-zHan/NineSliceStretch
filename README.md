# NineSliceStretch · AE 九宫格拉伸

**After Effects ScriptUI 面板：把一张完整贴图切成「左条 / 中条 / 右条」，横向拉伸不再出现渐变。**

![修复前后对比](docs/before-after-zoom.png)

> 修复前：中条带到了图标/透明边缘，横向拉伸把这一小段像素差放大成一大片渐变。
> 修复后：中条只取“每一行都完全相同”的纯色竖条，拉伸后内部完全均匀。

---

## 这是什么

在 AE 里做九宫格（横向三段）拉伸时，常见做法是把图切成左/中/右三段，再把中段拉宽。
如果中段不是纯色，或者用蒙版切出来的中段在缩放时把蒙版抗锯齿一起拉宽，画面就会出现“中间渐变 / 软边 / 亮线”。

这个脚本会：

1. 对选中的完整图标图层，**逐行验证**找到一条每一行颜色都完全一致的纯色竖条（可自动找，也可手动填 X / 宽度）；
2. 生成三个**独立**图层：
   - `<图层名>_左条`
   - `<图层名>_中条`（中条预合成，铺满，锚点在左边缘）
   - `<图层名>_右条`
3. **不创建空对象、不添加任何表达式**——三块完全独立，自己控制缩放和位置；
4. 原图层自动隐藏；
5. 中条用草稿点采样（Draft），缩放时不会在接缝处插值出软边 / 亮线。

## 功能

- **自动找中条**：扫描整张图，找“所有行完全相同”的竖向条带，自动填入 X 和宽度
- **手动指定**：也可以直接填 中条 X / 宽度
- **生成前验证**：验证不通过会报错提示，避免拉出渐变
- **命名清晰**：`_左条` / `_中条` / `_右条`
- **对齐方便**：三个切片的锚点都在各自左边缘并做了位置补偿，100% 时与原图完全对齐
- **可撤销**：全部操作在一个撤销组里，`Cmd/Ctrl + Z` 可撤销
- **冷合成预热**：合成还没渲染过时自动预热并异步重试（最多 5 次）

## 安装

### 方法一：装成 AE 面板（推荐）

1. 把 `NineSliceStretch.jsx` 复制到：
   - macOS：`~/Library/Preferences/Adobe/After Effects/<版本>/Scripts/ScriptUI Panels/`
   - Windows：`%APPDATA%\Adobe\After Effects\<版本>\Scripts\ScriptUI Panels\`
2. 重启 After Effects。
3. 菜单：**窗口 → NineSliceStretch.jsx** 打开面板。

### 方法二：临时运行

在 AE 里：**文件 → 脚本 → 运行脚本文件**，选择 `NineSliceStretch.jsx`。

> 首次使用如提示脚本权限，请在首选项里允许脚本写入文件/访问网络（Preferences → Scripting & Expressions）。

## 使用

1. 在时间线里选中一个**完整图像图层**（不要选已经切好的左/中/右切片）。
2. 点 **自动找中条**，或手动填写 **中条 X / 宽度**。
3. 点 **生成九宫格**。
4. 得到：`<原图层名>_左条`、`<原图层名>_中条`、`<原图层名>_右条`。
5. 要拉伸时：
   - 选中 `_中条`，调它的 **缩放 X**（锚点在左边缘，从左向右变宽；可打关键帧）；
   - 手动把 `_右条` 移到中条右边对齐；
   - `_左条` 保持不动。

## 为什么拉伸后会有渐变

- **中条不是纯色**：只要中条里混入图标边缘、阴影或透明渐变，横向拉伸时这一小段颜色变化就会被放大成一大片渐变。
- **中条带蒙版**：缩放带蒙版的中条时，蒙版边缘的抗锯齿会被一起拉宽，变成软边 / 亮线。

> 本脚本的 `_中条` 是“铺满预合成的图层”，不是被缩放蒙版的图层；加上 Draft 点采样，缩放时边界不会被插值成软边。

## 限制 / 注意

- 原图层需为 2D、无父级、无旋转、无关键帧 / 表达式、无蒙版 / 效果；不支持 3D。
- 中条宽度至少 2px，且 X > 0、右侧还要有右条空间。
- 自动找中条需要合成已经渲染过（合成窗口显示过画面）；冷合成会自动预热并异步重试 5 次（每次 0.8 秒）。
- 如果图里没有真正纯色的竖条，就手动选一段“颜色最接近”的区域，或先把图处理成纯色中条再用。
- 与旧版（v1.2）不同：v1.3 **不再**生成 `_拉伸控制` 空对象和 `横向拉伸(%)` 滑块；如果工程里存在旧切片，会提示先删除再生成。
- 测试环境：After Effects 2025 (25.6) / macOS。

## 文件

- `NineSliceStretch.jsx` — 插件本体（ScriptUI 面板 + 可直接运行），版本 v1.3
- `docs/before-after-zoom.png` — 渐变问题修复前后对比
- `docs/before-after-full.png` — 完整对比
- `LICENSE` — MIT

## English

**NineSliceStretch** is an After Effects ScriptUI panel that turns a full image layer into three independent slices — left, middle and right — for horizontal 9-slice stretching. It scans the image for a vertical strip whose columns are pixel-identical on every row (or lets you enter X / width manually), verifies it, and builds a clean center precomp. No expressions, no null controls: the middle slice scales cleanly without gradients, and the right slice is moved manually.

Tested on After Effects 2025 (25.6) on macOS. MIT License.
