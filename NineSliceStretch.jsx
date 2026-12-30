/*
 * 九宫格拉伸（横向 3 段）— After Effects ScriptUI 面板 / 脚本
 * NineSliceStretch.jsx
 *
 * 功能：对选中的一张完整贴图图层，自动找到一条“所有行完全相同”的竖向条带，
 * 一键生成 3 个图层：左条、中条、右条（命名 <原图层名>_左条 / _中条 / _右条）。
 * 中条是一个铺满预合成的图层，缩放它即可横向拉伸，不会把蒙版边缘拉成渐变。
 *
 * 完美贴合（v1.7）：
 *   生成时自动给“左条位置”和“右条位置”加 2 条表达式（不建空对象、不逐帧烘焙关键帧）：
 *   - 中条是位置主控：整体移动请移动中条；中条锚点在自己的正中间（宽/2, 高/2）；
 *   - 只缩放中条 X：以中心为轴左右对称展开（左缘向左、右缘向右）；
 *   - 左条/右条位置实时跟随中条左缘/右缘，中条怎么 K 帧动画，两边都逐帧完全贴合；
 *   - 左/右条蒙版边界与中条严格相接、不重叠（Dock 半透明，重叠会叠出亮线）。
 *   不想要自动跟随时，在时间线里移除中条/右条位置上的表达式后即可手动摆布。
 *
 * 安装（二选一）：
 *   1) 复制到 ~/Library/Preferences/Adobe/After Effects/<版本>/Scripts/ScriptUI Panels/
 *      重启 AE，在“窗口”菜单里打开 NineSliceStretch.jsx。
 *   2) 直接在 AE 里 文件 > 脚本 > 运行脚本文件 选这个文件（弹窗形式）。
 *
 * 用法：
 *   1) 时间线选中一个完整图像图层（不要选已经切好的左/中/右切片）。
 *      需要新 Dock 素材时，点“截 Dock 栏”：通过 AeroShot 截取 Dock 和 mask，
 *      自动把 Dock 图加到当前合成、mask 导入项目面板（需要 AeroShot CRE）。
 *   2) 点“自动找中条”，会填入中条起始 X 和宽度（可手动改）。
 *   3) 点“生成九宫格”。得到左条、中条、右条三个图层，并自动完美贴合。
 *      之后只对“中条”的缩放 X 做关键帧/拉伸，左条不动、右条实时跟随。
 *   4) 如果之后改了锚点/蒙版导致不贴合，选中任一 _左条/_中条/_右条 点“完美贴合”
 *      会重新挂上跟随表达式（不烘焙关键帧）。
 */

(function (thisObj) {
    /* 测试模式标志只影响“本次加载是否弹面板”，用完立即清掉，避免残留导致面板空白打不开 */
    var __nsSkipUI = ($.global.NineSliceStretchTestMode === true);
    $.global.NineSliceStretchTestMode = false;
    var VERSION = "1.7";
    var NS_NAME = "NineSliceStretch";

    function esc(s) {
        return String(s).replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    }
    function num(v) {
        var r = Math.round(v * 10000) / 10000;
        if (Math.abs(r) < 1e-7) r = 0;
        return String(r);
    }
    function getActiveComp() {
        var ai = app.project.activeItem;
        if (ai && (ai instanceof CompItem)) return ai;
        /* 面板获得焦点时 activeItem 可能不是合成，回退到“有选中图层的合成” */
        try {
            for (var i = 1; i <= app.project.numItems; i++) {
                var it = app.project.item(i);
                if (it instanceof CompItem && it.selectedLayers && it.selectedLayers.length > 0) return it;
            }
        } catch (e) { }
        return null;
    }
    function getSelectedLayer() {
        var comp = getActiveComp();
        if (!comp) throw new Error("请先打开一个合成，并在时间线里选中一个完整图像图层。");
        var sel = comp.selectedLayers;
        if (!sel || sel.length === 0) throw new Error("当前合成没有选中图层。请在时间线里点选一个完整图像图层（不要停在预合成视图里）。");
        return { comp: comp, layer: sel[0], count: sel.length };
    }
    function sourceDims(layer) {
        var src = layer.source;
        if (!src) throw new Error("选中的图层没有源素材（空对象/形状/文字等不能作为源图）。");
        var w = Math.round(src.width), h = Math.round(src.height);
        if (!(w > 0 && h > 0)) throw new Error("源素材尺寸无效。");
        return { w: w, h: h, src: src };
    }
    function ensureSourceLayer(layer) {
        if (!(layer instanceof AVLayer)) throw new Error("请选择 AV 图层（图片/视频/预合成），不是形状/文字/摄影机/灯光。");
        if (!layer.source) throw new Error("选中的图层没有源素材。");
    }

    function refreshWin(w) {
        try { w.layout.layout(true); } catch (e) { }
    }

    /* ---------------- 系统调用 / AeroShot 截 Dock ---------------- */
    function shq(s) {
        return "'" + String(s).split("'").join("'\\''") + "'";
    }
    function runCmd(cmd) {
        try { return String(system.callSystem(cmd)); } catch (e) { return ""; }
    }
    function trimStr(s) {
        return String(s).replace(/^\s+|\s+$/g, "");
    }
    /* defaults 输出会把中文转义成 \uXXXX，这里解码并去掉首尾引号 */
    function decodeDefaultsString(s) {
        s = trimStr(s);
        if (s.length >= 2 && s.charAt(0) == '"' && s.charAt(s.length - 1) == '"') s = s.substring(1, s.length - 1);
        var out = "", i = 0;
        while (i < s.length) {
            if (s.charAt(i) == "\\" && i + 5 < s.length) {
                var u = s.charAt(i + 1);
                if (u == "u" || u == "U") {
                    var h = s.substr(i + 2, 4);
                    if (/^[0-9a-fA-F]{4}$/.test(h)) {
                        out += String.fromCharCode(parseInt(h, 16));
                        i += 6;
                        continue;
                    }
                }
            }
            out += s.charAt(i);
            i++;
        }
        return out;
    }
    function aeroShotDir() {
        var raw = runCmd("defaults read local.turacyn.aeroshot saveDirectory 2>/dev/null");
        var d = decodeDefaultsString(raw);
        if (!d) d = Folder.desktop.fsName;
        return new Folder(d);
    }
    function aeroShotRunning() {
        return trimStr(runCmd("pgrep -x AeroShot 2>/dev/null")).length > 0;
    }
    function listDockFiles(dir) {
        var out = [];
        try {
            var fs = dir.getFiles();
            for (var i = 0; i < fs.length; i++) {
                var f = fs[i];
                if (!(f instanceof File)) continue;
                var n = f.name;
                if (/^Dock.*_b1\.png$/.test(n) || /^Dock.*_mask\.png$/.test(n)) out.push(n);
            }
        } catch (e) { }
        return out;
    }
    function hasName(arr, n) {
        for (var i = 0; i < arr.length; i++) if (arr[i] == n) return true;
        return false;
    }
    /* 点击 AeroShot 状态菜单第 1 项“截取 Dock”；返回 osascript 输出（出错时用于提示） */
    function triggerAeroShotDock() {
        var appPath = "/Applications/AeroShot CRE for Mac.app";
        if (!(new File(appPath)).exists) throw new Error("没有找到 AeroShot CRE：" + appPath);
        if (!aeroShotRunning()) {
            runCmd("open -g " + shq(appPath));
            var n = 0;
            while (n < 40 && !aeroShotRunning()) { $.sleep(200); n++; }
            if (!aeroShotRunning()) throw new Error("AeroShot 没有启动成功，请先手动打开 AeroShot CRE。");
            $.sleep(800);
        }
        var script = 'tell application "System Events" to tell process "AeroShot" to click menu item 1 of menu 1 of menu bar item 1 of menu bar 1';
        return runCmd("osascript -e " + shq(script) + " 2>&1");
    }
    function importDockPair(dockFile, maskFile, comp) {
        var dockItem = null, maskItem = null, layer = null;
        app.beginUndoGroup("截取 Dock");
        try {
            dockItem = app.project.importFile(new ImportOptions(dockFile));
            if (maskFile) maskItem = app.project.importFile(new ImportOptions(maskFile));
            if (comp) {
                try {
                    layer = comp.layers.add(dockItem);
                    layer.name = dockItem.name;
                    layer.property("ADBE Transform Group").property("ADBE Position").setValue([comp.width / 2, comp.height - dockItem.height / 2]);
                    for (var i = 1; i <= comp.numLayers; i++) comp.layer(i).selected = false;
                    layer.selected = true;
                    comp.openInViewer();
                } catch (e) { layer = null; }
            }
        } catch (e) {
            app.endUndoGroup();
            throw e;
        }
        app.endUndoGroup();
        var msg = "已截取 Dock：" + dockItem.name + (maskItem ? "，mask：" + maskItem.name : "（没有找到同序号 mask）") + "。";
        msg += layer ? "已加到当前合成底部并选中。" : "已导入项目面板（没有活动合成，未加入合成）。";
        return { dock: dockItem, mask: maskItem, layer: layer, message: msg };
    }
    /* 截 Dock 是异步的：点击后按定时器轮询保存目录，等出现新的 Dock*_b1.png + _mask.png 再导入 */
    function startDockCapture(win, status, comp) {
        $.global.__nsDockCapture = null;
        if ($.global.__nsDockTask) { try { app.cancelTask($.global.__nsDockTask); } catch (e) { } $.global.__nsDockTask = null; }
        var dir = aeroShotDir();
        if (!dir.exists) throw new Error("AeroShot 保存目录不存在：" + dir.fsName + "（可在 AeroShot 设置里改，或确认默认目录）。");
        var existing = listDockFiles(dir);
        var out = triggerAeroShotDock();
        if (/error|错误|不允许|not allowed|denied|-1743/i.test(out)) {
            throw new Error("无法控制 AeroShot（System Events）：\n" + trimStr(out) + "\n请在“系统设置 > 隐私与安全性 > 自动化”里允许 After Effects 控制 System Events。");
        }
        $.global.__nsDockCapture = { dir: dir, existing: existing, comp: comp, win: win, status: status, attempts: 0 };
        $.global.__nsDockTask = app.scheduleTask("__nsDockPoll()", 400, false);
    }

    /* 采样表达式：先按“整列平均色”快速找最宽的相同竖条（一次采样覆盖整列），
       用 Slider Control 返回数字（Point Control 在本机 AE 会报“数字结果无效”）。
       wantS=true 返回起始 X，false 返回宽度。找不到返回 0。
       精确边界由 refineExpr 用所有行修正。 */
    function scanExpr(layer, wantS) {
        var ret = wantS ? "bestS" : "bestW";
        return "(function(){" +
            "var L=thisComp.layer(\"" + esc(layer.name) + "\");" +
            "var w=Math.round(L.source.width),h=Math.round(L.source.height);" +
            "var bestS=0,bestW=0,bestDist=1e12;" +
            "var curS=0,curW=0,curA=0,pr=-1,pg=-1,pb=-1,pa=-1;" +
            "for(var x=0;x<w;x++){" +
            "var c=L.sampleImage([x,Math.round((h-1)/2)],[0.1,h/2],false,time);" +
            "var r=Math.round(c[0]*255),g=Math.round(c[1]*255),b=Math.round(c[2]*255),a=Math.round(c[3]*255);" +
            "var same=(x>0&&r==pr&&g==pg&&b==pb&&a==pa);" +
            "pr=r;pg=g;pb=b;pa=a;" +
            "if(x==0){curS=0;curW=1;curA=a;}" +
            "else if(same){curW++;}" +
            "else{" +
            "if(curW>=2&&curS>0&&(curS+curW)<w&&curA>0){" +
            "var dist=Math.abs((curS+curW/2)-w/2);" +
            "if(curW>bestW||(curW==bestW&&dist<bestDist)){bestW=curW;bestDist=dist;bestS=curS;}" +
            "}" +
            "curS=x;curW=1;curA=a;" +
            "}" +
            "}" +
            "if(curW>=2&&curS>0&&(curS+curW)<w&&curA>0){" +
            "var dist2=Math.abs((curS+curW/2)-w/2);" +
            "if(curW>bestW||(curW==bestW&&dist2<bestDist)){bestW=curW;bestDist=dist2;bestS=curS;}" +
            "}" +
            "return " + ret + ";" +
            "})()";
    }

    function addSlider(nl, name, expr) {
        var fx = nl.property("ADBE Effect Parade").addProperty("ADBE Slider Control");
        fx.name = name;
        fx.property(1).expression = expr;
    }

    /* 全行精确表达：在 [x0,x1] 窗口内逐列比较所有行，返回最长完全一致条带的起点/宽度。
       coarse 扫描只用 12 行，可能在阴影边缘多算 1 列；这里用所有行把它修正。 */
    function refineExpr(layer, s, w, wantS) {
        var dims = sourceDims(layer);
        var W = dims.w, H = dims.h;
        var x0 = Math.max(1, s - 3), x1 = Math.min(W - 2, s + w + 2);
        var ret = wantS ? "bestS" : "bestW";
        var evalRun =
            "if(curW>=2&&curS>0&&(curS+curW)<W){" +
            "var m=L.sampleImage([Math.floor(curS+curW/2),Math.floor((H-1)/2)],[0.1,0.1],false,time);" +
            "if(Math.round(m[3]*255)>0){" +
            "var d=Math.abs((curS+curW/2)-W/2);" +
            "if(curW>bestW||(curW==bestW&&d<bestDist)){bestW=curW;bestDist=d;bestS=curS;}" +
            "}" +
            "}";
        return "(function(){" +
            "var L=thisComp.layer(\"" + esc(layer.name) + "\");" +
            "var W=" + W + ",H=" + H + ";" +
            "var bestS=0,bestW=0,bestDist=1e12;" +
            "var curS=" + x0 + ",curW=1;" +
            "for(var x=" + (x0 + 1) + ";x<=" + x1 + ";x++){" +
            "var same=true;" +
            "for(var y=0;y<H;y++){" +
            "var a=L.sampleImage([x-1,y],[0.1,0.1],false,time);" +
            "var b=L.sampleImage([x,y],[0.1,0.1],false,time);" +
            "if(Math.round(a[0]*255)!=Math.round(b[0]*255)||Math.round(a[1]*255)!=Math.round(b[1]*255)||Math.round(a[2]*255)!=Math.round(b[2]*255)||Math.round(a[3]*255)!=Math.round(b[3]*255)){same=false;break;}" +
            "}" +
            "if(same){curW++;}" +
            "else{" + evalRun + "curS=x;curW=1;}" +
            "}" +
            evalRun +
            "return " + ret + ";" +
            "})()";
    }

    /* 冷启动的合成里表达式可能取不到像素。渲染是异步的，这里只触发渲染，
       真正重试由界面上的定时器（__nsAutoRetry）完成。 */
    function warmUp(comp) {
        try {
            if (typeof comp.saveFrameToPng !== "function") return;
            var f = new File(Folder.temp.fsName + "/ninestretch_warm.png");
            comp.saveFrameToPng(comp.time, f);
        } catch (e) { }
    }

    /* 找纯色竖条。返回 [startX, width]，找不到返回 [0,0]。 */
    function findStrip(layer) {
        ensureSourceLayer(layer);
        var comp = layer.containingComp;
        var w = sourceDims(layer).w;
        function coarse() {
            var o = [0, 0];
            var nl = comp.layers.addNull(comp.duration);
            nl.name = "__NineSliceScan__";
            try {
                addSlider(nl, "起始X", scanExpr(layer, true));
                addSlider(nl, "宽度", scanExpr(layer, false));
                /* 新增效果后旧引用会失效，按名称重新取 */
                var ep = nl.property("ADBE Effect Parade");
                var s = Math.round(ep.property("起始X").property(1).value);
                var wd = Math.round(ep.property("宽度").property(1).value);
                if (wd >= 2 && s >= 0 && s + wd <= w) o = [s, wd];
            } finally {
                try { nl.remove(); } catch (e) { }
            }
            return o;
        }
        var out = coarse();
        if (out[1] < 2) {
            /* 触发一次渲染把像素缓存热起来；界面会异步重试。 */
            warmUp(comp);
            return [0, 0];
        }
        /* 全行精确修正 */
        var nl2 = comp.layers.addNull(comp.duration);
        nl2.name = "__NineSliceRefine__";
        try {
            addSlider(nl2, "修正X", refineExpr(layer, out[0], out[1], true));
            addSlider(nl2, "修正宽度", refineExpr(layer, out[0], out[1], false));
            var ep2 = nl2.property("ADBE Effect Parade");
            var rs = Math.round(ep2.property("修正X").property(1).value);
            var rw = Math.round(ep2.property("修正宽度").property(1).value);
            if (rw >= 2 && rs > 0 && rs + rw < w) out = [rs, rw];
            else out = [0, 0];
        } finally {
            try { nl2.remove(); } catch (e) { }
        }
        return out;
    }

    /* 验证 [start,start+width) 是否在所有采样行上完全一致，且中间不透明。返回 true/false */
    function verifyStrip(layer, start, width) {
        ensureSourceLayer(layer);
        var comp = layer.containingComp;
        var dims = sourceDims(layer);
        var w = dims.w, h = dims.h;
        start = Math.round(start); width = Math.round(width);
        if (!(width >= 1 && start >= 0 && start + width <= w)) return false;
        var nl = comp.layers.addNull(comp.duration);
        nl.name = "__NineSliceVerify__";
        var ok = false;
        try {
            var step = Math.max(1, Math.floor(width / 48));
            /* 采样行数按预算自适应：窄条带（如 19px）会检查所有 102 行 */
            var budget = 30000;
            var rowStep = Math.max(1, Math.ceil(width * h / budget));
            var rows = [];
            for (var yy = 0; yy < h; yy += rowStep) rows.push(yy);
            var expr =
                "(function(){" +
                "var L=thisComp.layer(\"" + esc(layer.name) + "\");" +
                "var rows=[" + rows.join(",") + "];" +
                "var n=rows.length;var pr=[],pg=[],pb=[],pa=[];" +
                "var x0=" + start + ";" +
                "for(var k=0;k<n;k++){" +
                "var c=L.sampleImage([x0,rows[k]],[0.1,0.1],false,time);" +
                "pr[k]=Math.round(c[0]*255);pg[k]=Math.round(c[1]*255);pb[k]=Math.round(c[2]*255);pa[k]=Math.round(c[3]*255);" +
                "}" +
                "var bad=0;" +
                "for(var x=" + start + ";" + "x<" + (start + width) + ";x+=" + step + "){" +
                "for(var k2=0;k2<n;k2++){" +
                "var c2=L.sampleImage([x,rows[k2]],[0.1,0.1],false,time);" +
                "if(Math.round(c2[0]*255)!=pr[k2]||Math.round(c2[1]*255)!=pg[k2]||Math.round(c2[2]*255)!=pb[k2]||Math.round(c2[3]*255)!=pa[k2]){bad=1;break;}" +
                "}" +
                "if(bad)break;" +
                "}" +
                "if(!bad){" +
                "var mid=L.sampleImage([" + Math.floor(start + width / 2) + "," + Math.floor((h - 1) / 2) + "],[0.1,0.1],false,time);" +
                "if(Math.round(mid[3]*255)<=0)bad=2;" +
                "}" +
                "return bad==0?1:0;" +
                "})()";
            addSlider(nl, "验证", expr);
            ok = (Math.round(nl.property("ADBE Effect Parade").property("验证").property(1).value) == 1);
        } finally {
            try { nl.remove(); } catch (e) { }
        }
        return ok;
    }

    function addRectMask(layer, x0, x1, h) {
        var mp = layer.property("ADBE Mask Parade");
        while (mp.numProperties > 0) mp.property(1).remove();
        var m = mp.addProperty("ADBE Mask Atom");
        var big = Math.max(h * 2, 500);
        var shape = new Shape();
        var v0 = [x0, -big], v1 = [x1, -big], v2 = [x1, h + big], v3 = [x0, h + big];
        shape.vertices = [v0, v1, v2, v3];
        shape.inTangents = [[0, 0], [0, 0], [0, 0], [0, 0]];
        shape.outTangents = [[0, 0], [0, 0], [0, 0], [0, 0]];
        shape.closed = true;
        m.property("ADBE Mask Shape").setValue(shape);
        m.property("ADBE Mask Feather").setValue([0, 0]);
        try { m.maskMode = MaskMode.ADD; } catch (e) { }
        return m;
    }

    /* 生成九宫格（横向 3 段）。返回描述对象。 */
    function buildSlices(layer, start, width) {
        ensureSourceLayer(layer);
        start = Math.round(start); width = Math.round(width);
        var comp = layer.containingComp;
        var dims = sourceDims(layer);
        var W = dims.w, H = dims.h, src = dims.src;
        if (!(width >= 2)) throw new Error("中条宽度至少 2 像素。");
        if (!(start >= 0 && start + width <= W)) throw new Error("中条超出图像范围。");
        if (start < 1) throw new Error("中条 X 必须大于 0，否则没有左条。");
        if (start + width >= W) throw new Error("中条右侧必须留出空间，否则没有右条。");
        if (layer.threeDLayer) throw new Error("暂不支持 3D 图层，请在 2D 下使用。");
        if (layer.parent) throw new Error("原图层有父级，请先取消父级（或先建好父级空对象再对整组使用）。");
        if (Math.abs(layer.transform.rotation.value) > 0.001) throw new Error("原图层有旋转，请先把旋转归零。");
        var P = layer.transform.position.value;
        var A = layer.transform.anchorPoint.value;
        var S = layer.transform.scale.value;
        var px = [layer.transform.position, layer.transform.anchorPoint, layer.transform.scale];
        for (var i = 0; i < px.length; i++) {
            if (px[i].numKeys > 0 || px[i].expressionEnabled) throw new Error("原图层的位移/锚点/缩放带关键帧或表达式，请先烘焙/移除后再用。");
        }
        try {
            if (layer.hasTrackMatte) throw new Error("原图层被用作轨道遮罩，暂不支持。");
        } catch (e) { if (String(e).indexOf("轨道遮罩") >= 0) throw e; }
        if (layer.property("ADBE Mask Parade").numProperties > 0) throw new Error("原图层带蒙版，请先应用并移除蒙版（或栅格化）后再用。");
        if (layer.property("ADBE Effect Parade").numProperties > 0) throw new Error("原图层带效果，九宫格无法保证中条与左右一致；请先栅格化后再用。");
        if (!verifyStrip(layer, start, width)) throw new Error("所选条带不是“所有行完全一致”的纯色条带，拉伸会出现渐变。请重新自动检测或调整 X/宽度。");

        var base = layer.name;
        var existing = ["_左条", "_中条", "_右条"];
        for (var e = 0; e < existing.length; e++) {
            try { if (comp.layer(base + existing[e])) throw new Error("已存在同名图层 " + base + existing[e] + "，请先撤销/删除旧的九宫格。"); } catch (err) { if (String(err).indexOf("已存在同名") >= 0) throw err; }
        }
        /* 旧版（v1.2）会生成 _左/_中/_右/_拉伸控制；检测到就先提醒，避免两套切片叠在一起 */
        var legacy = ["_左", "_中", "_右", "_拉伸控制"];
        for (var g = 0; g < legacy.length; g++) {
            try { if (comp.layer(base + legacy[g])) throw new Error("检测到旧版生成的切片 " + base + legacy[g] + "，请先删除旧切片（_左/_中/_右/_拉伸控制）再生成。"); } catch (err2) { if (String(err2).indexOf("检测到旧版") >= 0) throw err2; }
        }

        var leftName = base + "_左条";
        var rightName = base + "_右条";
        var centerName = base + "_中条";
        var tileName = base + "_中条预合成";
        var tile = null, left = null, right = null, center = null;
        app.beginUndoGroup("九宫格拉伸");
        try {
            /* 中条预合成：把源素材放到一条 width x H 的合成里，铺满，无蒙版 */
            var tileFinal = tileName, n = 1;
            while (true) {
                var exists = false;
                for (var it = 1; it <= app.project.numItems; it++) {
                    if (app.project.item(it).name == tileFinal) { exists = true; break; }
                }
                if (!exists) break;
                n++; tileFinal = tileName + n;
            }
            tile = app.project.items.addComp(tileFinal, width, H, comp.pixelAspect, comp.duration, comp.frameRate);
            try { if (src.parentFolder) tile.parentFolder = src.parentFolder; } catch (e) { }
            var tl = tile.layers.add(src);
            tl.name = base + "_中条源";
            tl.anchorPoint.setValue([start, 0]);
            tl.position.setValue([0, 0]);
            tl.scale.setValue([100, 100]);

            /* 左右切片：复制原图层 + 蒙版（1:1）。边界严格停在纯色条带边缘，
               与中条精确相接（不要重叠：Dock 半透明，重叠会把 alpha 叠加成亮线）。 */
            left = layer.duplicate();
            left.name = leftName;
            addRectMask(left, 0, start, H);

            var rx = start + width;
            right = layer.duplicate();
            right.name = rightName;
            addRectMask(right, rx, W, H);

            /* 中条：预合成图层，锚点在自己的正中间（宽度/2, 高度/2），
               它是位置主控：移动中条整组跟着动；缩放 X 时以中条中心为轴，
               左缘向左、右缘向右对称展开，左右条由表达式跟随。 */
            var compStartX = P[0] + (start - A[0]) * S[0] / 100;
            center = comp.layers.add(tile);
            center.name = centerName;
            center.property("ADBE Transform Group").property("ADBE Anchor Point").setValue([width / 2, H / 2]);
            center.property("ADBE Transform Group").property("ADBE Position").setValue([P[0] + ((start + width / 2) - A[0]) * S[0] / 100, P[1] + ((H / 2) - A[1]) * S[1] / 100]);
            center.property("ADBE Transform Group").property("ADBE Scale").setValue([S[0], S[1]]);
            center.property("ADBE Transform Group").property("ADBE Opacity").setValue(layer.transform.opacity.value);
            try { center.blendingMode = layer.blendingMode; } catch (e) { }
            /* 中条横向是纯色，用草稿(点采样)避免缩放时边缘被插值出软边/亮线 */
            try { center.quality = LayerQuality.DRAFT; } catch (e) { }

            /* 层级：左右条在上、中条在下（中条为纯色底，左右条边缘盖在其上） */
            try { left.moveToBeginning(); right.moveToBeginning(); } catch (e) { }
            left.label = 9; right.label = 9; center.label = 10;

            /* 自动完美贴合：2 条位置表达式（不建空对象，不逐帧烘焙关键帧） */
            applyFit(left, center, right, start, rx);

            /* 隐藏原图 */
            layer.enabled = false;
            try { comp.openInViewer(); } catch (e) { }
        } catch (e) {
            try { if (center) center.remove(); } catch (x) { }
            try { if (right) right.remove(); } catch (x) { }
            try { if (left) left.remove(); } catch (x) { }
            try { if (tile) tile.remove(); } catch (x) { }
            app.endUndoGroup();
            throw e;
        }
        app.endUndoGroup();
        return { ok: true, start: start, width: width, left: leftName, center: centerName, right: rightName, tile: tileFinal };
    }

    /* 读取 左/右条 蒙版的左右边界（图层源像素坐标） */
    function maskXBounds(layer) {
        var mp = layer.property("ADBE Mask Parade");
        if (!mp || mp.numProperties < 1) throw new Error(layer.name + " 没有蒙版，无法读取切片边界。");
        var mn = 1e9, mx = -1e9;
        for (var mi = 1; mi <= mp.numProperties; mi++) {
            try {
                var msh = mp.property(mi).property("ADBE Mask Shape").value;
                var vs = msh.vertices;
                for (var vi = 0; vi < vs.length; vi++) {
                    if (vs[vi][0] < mn) mn = vs[vi][0];
                    if (vs[vi][0] > mx) mx = vs[vi][0];
                }
            } catch (e) { }
        }
        if (mn === 1e9) throw new Error("无法读取 " + layer.name + " 的蒙版边界。");
        return [mn, mx];
    }
    function clearAnimProp(prop) {
        try { if (prop.expressionEnabled) prop.expressionEnabled = false; } catch (e) { }
        try { if (prop.expression) prop.expression = ""; } catch (e) { }
        var guard = 0;
        while (prop.numKeys > 0 && guard < 10000) {
            guard++;
            try { prop.removeKey(prop.numKeys); } catch (e2) { break; }
        }
    }

    /* 完美贴合（v1.7）：中条是位置主控，锚点在正中间；中条位置不加表达式。
       左条、右条的位置各 1 条表达式，实时贴住中条的左缘/右缘：
       - 移动中条 → 整组移动；
       - 缩放中条 X → 以中条中心为轴左右对称展开，左右条逐帧跟随；
       - 不建空对象、不逐帧烘焙关键帧。蒙版边界严格相接、不重叠。 */
    function applyFit(left, center, right, start, rx) {
        var lName = esc(left.name), cName = esc(center.name);
        var lExpr = 'var C=thisComp.layer("' + cName + '");\n' +
            'var cl=C.transform.position[0]-C.transform.anchorPoint[0]*C.transform.scale[0]/100;\n' +
            'var ct=C.transform.position[1]-C.transform.anchorPoint[1]*C.transform.scale[1]/100;\n' +
            '[cl-(' + num(start) + '-thisLayer.transform.anchorPoint[0])*thisLayer.transform.scale[0]/100, ct+thisLayer.transform.anchorPoint[1]*thisLayer.transform.scale[1]/100];';
        var rExpr = 'var C=thisComp.layer("' + cName + '");\n' +
            'var cr=C.transform.position[0]+(C.source.width-C.transform.anchorPoint[0])*C.transform.scale[0]/100;\n' +
            'var ct=C.transform.position[1]-C.transform.anchorPoint[1]*C.transform.scale[1]/100;\n' +
            '[cr-(' + num(rx) + '-thisLayer.transform.anchorPoint[0])*thisLayer.transform.scale[0]/100, ct+thisLayer.transform.anchorPoint[1]*thisLayer.transform.scale[1]/100];';
        var cp = center.transform.position;
        try { if (cp.expressionEnabled) cp.expressionEnabled = false; } catch (e0) { }
        try { if (cp.expression) cp.expression = ""; } catch (e1) { }
        var lp = left.transform.position;
        var rp = right.transform.position;
        lp.expression = lExpr;
        try { lp.expressionEnabled = true; } catch (e2) { }
        rp.expression = rExpr;
        try { rp.expressionEnabled = true; } catch (e3) { }
    }

    /* 重新贴合：选中 左条/中条/右条 任一个，重新挂上完美贴合表达式。
       不再烘焙关键帧；图层原有的位置关键帧会被表达式实时结果覆盖。 */
    function snapStrips(layer) {
        if (!(layer instanceof AVLayer)) throw new Error("请选中生成的 左条 / 中条 / 右条 图层之一。");
        var comp = layer.containingComp;
        var m = /_(左条|中条|右条)$/.exec(layer.name);
        if (!m) throw new Error("请选中生成的 左条 / 中条 / 右条 图层之一（图层名以 _左条/_中条/_右条 结尾）。");
        var base = layer.name.substring(0, layer.name.length - m[0].length);
        var left = null, center = null, right = null;
        try { left = comp.layer(base + "_左条"); } catch (e) { }
        try { center = comp.layer(base + "_中条"); } catch (e) { }
        try { right = comp.layer(base + "_右条"); } catch (e) { }
        if (!left || !center || !right) throw new Error("没有找到成对的 " + base + "_左条 / _中条 / _右条。");
        var all = [left, center, right];
        for (var i = 0; i < all.length; i++) {
            if (all[i].threeDLayer) throw new Error("暂不支持 3D 图层。");
            if (all[i].parent) throw new Error("切片带有父级。请先取消父级，再重新生成/贴合。");
            var rotP = all[i].transform.rotation;
            if (Math.abs(rotP.value) > 0.001 || rotP.numKeys > 0 || rotP.expressionEnabled) throw new Error("切片带有旋转（或旋转动画），请先把旋转归零/清除。");
        }
        var lB = maskXBounds(left), rB = maskXBounds(right);
        /* 蒙版边界：左条右缘 = start，右条左缘 = rx（与中条严格相接、不重叠） */
        var start = Math.round(lB[1]);
        var rx = Math.round(rB[0]);
        var expectW = center.source.width;
        if (Math.abs((rx - start) - expectW) > 1) {
            throw new Error("切片边界不一致（左条/中条/右条可能不是同一版生成的）。请删除旧切片、重新生成九宫格。");
        }
        app.beginUndoGroup("完美贴合");
        var result;
        try {
            /* 兼容旧版切片：把中条锚点校正到正中间，同时保持当前画面位置不跳；
               若中条位置还带着旧版跟随表达式，先固化当前值并移除。 */
            var ca = center.transform.anchorPoint;
            var cPos = center.transform.position;
            var cScale = center.transform.scale.value;
            var cAn = ca.value;
            var cpNow = cPos.value;
            var mid = [center.source.width / 2, center.source.height / 2];
            var dx = (mid[0] - cAn[0]) * cScale[0] / 100;
            var dy = (mid[1] - cAn[1]) * cScale[1] / 100;
            ca.setValue(mid);
            try { if (cPos.expressionEnabled) cPos.expressionEnabled = false; } catch (e0) { }
            try { if (cPos.expression) cPos.expression = ""; } catch (e1) { }
            if (cPos.numKeys > 0) {
                for (var ki = 1; ki <= cPos.numKeys; ki++) {
                    var kv = cPos.keyValue(ki);
                    cPos.setValueAtKey(ki, [kv[0] + dx, kv[1] + dy]);
                }
            } else {
                cPos.setValue([cpNow[0] + dx, cpNow[1] + dy]);
            }
            applyFit(left, center, right, start, rx);
            result = { mode: "expressions", start: start, rx: rx, animated: true };
        } catch (e) {
            app.endUndoGroup();
            throw e;
        }
        app.endUndoGroup();
        return result;
    }

    /* 定时器：轮询 AeroShot 保存目录，出现新的 Dock*_b1.png（以及 _mask.png）后导入 */
    $.global.__nsDockPoll = function () {
        var st = $.global.__nsDockCapture;
        if (!st) return;
        try {
            var names = listDockFiles(st.dir);
            var nb = null;
            for (var i = 0; i < names.length; i++) {
                var n = names[i];
                if (/^Dock.*_b1\.png$/.test(n) && !hasName(st.existing, n)) { nb = n; break; }
            }
            if (nb) {
                var mask = nb.replace(/_b1\.png$/, "_mask.png");
                if (!hasName(names, mask)) {
                    st.attempts++;
                    if (st.attempts < 40) {
                        st.status.text = "检测到 Dock 图，等待 mask 写入…";
                        refreshWin(st.win);
                        $.global.__nsDockTask = app.scheduleTask("__nsDockPoll()", 400, false);
                        return;
                    }
                }
                var dockFile = new File(st.dir.fsName + "/" + nb);
                var maskFile = hasName(names, mask) ? new File(st.dir.fsName + "/" + mask) : null;
                var res = importDockPair(dockFile, maskFile, st.comp);
                st.status.text = res.message;
                refreshWin(st.win);
                $.global.__nsDockCapture = null;
                $.global.__nsDockTask = null;
                return;
            }
            st.attempts++;
            if (st.attempts >= 30) {
                st.status.text = "没有检测到新的 Dock 截图（目录：" + st.dir.fsName + "）。请确认 AeroShot 的“截取 Dock”可用、保存目录正确，且没有开启“只复制到剪贴板”。";
                refreshWin(st.win);
                $.global.__nsDockCapture = null;
                $.global.__nsDockTask = null;
                return;
            }
            st.status.text = "等待 AeroShot 保存 Dock 截图…（" + st.attempts + "/30）";
            refreshWin(st.win);
            $.global.__nsDockTask = app.scheduleTask("__nsDockPoll()", 400, false);
        } catch (e) {
            try { st.status.text = "截取 Dock 出错: " + e.toString(); refreshWin(st.win); } catch (x) { }
            $.global.__nsDockCapture = null;
            $.global.__nsDockTask = null;
        }
    };

    /* 对外 API（便于脚本调用/测试） */
    $.global.NineSliceStretch = { version: VERSION, findStrip: findStrip, verifyStrip: verifyStrip, buildSlices: buildSlices, snapStrips: snapStrips, scanExpr: scanExpr, refineExpr: refineExpr, sourceDims: sourceDims, warmUp: warmUp, aeroShotDir: aeroShotDir, triggerAeroShotDock: triggerAeroShotDock };

    /* 冷合成时自动找中条的异步重试（由 scheduleTask 调用） */
    $.global.__nsAutoRetry = function () {
        var c = $.global.__NS_retry;
        if (!c) return;
        try {
            var r = findStrip(c.layer);
            if (r[1] >= 2) {
                c.ex.text = String(r[0]);
                c.ew.text = String(r[1]);
                var ok = verifyStrip(c.layer, r[0], r[1]);
                c.status.text = "找到纯色中条: X=" + r[0] + ", 宽=" + r[1] + (ok ? "（验证通过）" : "（验证未通过，请调整）");
                $.global.__NS_retry = null;
                $.global.__NS_task = null;
                try { c.win.layout.layout(true); } catch (e) { }
            } else if (c.attempt < 5) {
                c.attempt++;
                c.status.text = "合成还没完全渲染，正在预热后重试…（" + c.attempt + "/5）";
                try { c.win.layout.layout(true); } catch (e) { }
                warmUp(c.layer.containingComp);
                $.global.__NS_task = app.scheduleTask("__nsAutoRetry()", 800, false);
            } else {
                c.status.text = "没有找到纯色竖条，请手动填写 X 和宽度（要求每一行在该范围内颜色完全一致）。";
                try { c.win.layout.layout(true); } catch (e) { }
                $.global.__NS_retry = null;
                $.global.__NS_task = null;
            }
        } catch (e) {
            try { c.status.text = "出错: " + e.toString(); } catch (x) { }
            $.global.__NS_retry = null;
            $.global.__NS_task = null;
        }
    };

    function buildUI(thisObj) {
        var win;
        if (thisObj instanceof Panel) {
            win = thisObj;
        } else {
            win = new Window("palette", "九宫格拉伸", undefined, { resizeable: true });
        }
        win.orientation = "column";
        win.alignChildren = ["fill", "top"];
        win.spacing = 6;
        win.margins = 10;

        var t1 = win.add("statictext", undefined, "1) 时间线选中一个完整图像图层（不要选切片）");
        t1.alignment = ["left", "top"];
        var t2 = win.add("statictext", undefined, "2) 自动找中条，或手动填写 X / 宽度；需要新 Dock 素材点“截 Dock 栏”");
        t2.alignment = ["left", "top"];

        var row1 = win.add("group");
        row1.orientation = "row";
        row1.alignChildren = ["left", "center"];
        row1.add("statictext", undefined, "中条 X:");
        var ex = row1.add("edittext", undefined, "");
        ex.characters = 6;
        row1.add("statictext", undefined, "宽度:");
        var ew = row1.add("edittext", undefined, "");
        ew.characters = 5;

        var row2 = win.add("group");
        row2.orientation = "row";
        row2.alignChildren = ["fill", "center"];
        var btnAuto = row2.add("button", undefined, "自动找中条");
        var btnBuild = row2.add("button", undefined, "生成九宫格");
        btnAuto.alignment = ["fill", "center"];
        btnBuild.alignment = ["fill", "center"];

        var row3 = win.add("group");
        row3.orientation = "row";
        row3.alignChildren = ["fill", "center"];
        var btnDock = row3.add("button", undefined, "截 Dock 栏");
        var btnSnap = row3.add("button", undefined, "完美贴合");
        btnDock.alignment = ["fill", "center"];
        btnSnap.alignment = ["fill", "center"];

        var status = win.add("statictext", undefined, "就绪。");
        status.alignment = ["left", "top"];
        status.preferredSize.width = 300;
        status.preferredSize.height = 40;

        var t3 = win.add("statictext", undefined, "生成后自动完美贴合：左条是位置主控（整体移动请移左条），中条只缩放X向右拉宽，右条实时跟随（表达式，不逐帧K帧、不建空对象）。蒙版边界不重叠，避免半透明 Dock 叠出亮线。");
        t3.alignment = ["left", "top"];
        t3.preferredSize.width = 320;
        t3.preferredSize.height = 46;

        function setStatus(s) { status.text = s; }

        function applyFound(layer, r) {
            ex.text = String(r[0]);
            ew.text = String(r[1]);
            var ok = verifyStrip(layer, r[0], r[1]);
            setStatus("找到纯色中条: X=" + r[0] + ", 宽=" + r[1] + (ok ? "（验证通过）" : "（验证未通过，请调整）"));
        }

        btnAuto.onClick = function () {
            try {
                var picked = getSelectedLayer();
                setStatus("正在扫描像素，请稍候…");
                try { win.layout.layout(true); } catch (e) { }
                if ($.global.__NS_task) { try { app.cancelTask($.global.__NS_task); } catch (e) { } $.global.__NS_task = null; }
                $.global.__NS_retry = null;
                var r = findStrip(picked.layer);
                if (r[1] >= 2) {
                    applyFound(picked.layer, r);
                } else {
                    setStatus("合成还没完全渲染，正在预热后重试…（1/5）");
                    warmUp(picked.layer.containingComp);
                    $.global.__NS_retry = { layer: picked.layer, attempt: 1, win: win, ex: ex, ew: ew, status: status };
                    $.global.__NS_task = app.scheduleTask("__nsAutoRetry()", 800, false);
                }
            } catch (e) {
                setStatus("出错: " + e.toString());
                alert("九宫格拉伸: " + e.toString());
            }
        };

        btnBuild.onClick = function () {
            try {
                var picked = getSelectedLayer();
                var s = parseInt(ex.text, 10), wd = parseInt(ew.text, 10);
                if (isNaN(s) || isNaN(wd)) { alert("请先填好中条 X 和宽度，或点“自动找中条”。"); return; }
                setStatus("正在生成…");
                try { win.layout.layout(true); } catch (e) { }
                var res = buildSlices(picked.layer, s, wd);
                setStatus("已生成并自动完美贴合: 左条 / 中条 / 右条（" + res.left + "、" + res.center + "、" + res.right + "）。只缩放中条X即可拉伸。");
            } catch (e) {
                setStatus("出错: " + e.toString());
                alert("九宫格拉伸: " + e.toString());
            }
        };

        btnDock.onClick = function () {
            try {
                var comp = getActiveComp();
                setStatus("正在调用 AeroShot 截取 Dock…");
                refreshWin(win);
                startDockCapture(win, status, comp);
            } catch (e) {
                setStatus("出错: " + e.toString());
                alert("九宫格拉伸: " + e.toString());
            }
        };

        btnSnap.onClick = function () {
            try {
                var picked = getSelectedLayer();
                setStatus("正在重新挂完美贴合…");
                refreshWin(win);
                var r = snapStrips(picked.layer);
                setStatus("已完美贴合（实时表达式，无关键帧）：左条移动整条，中条缩放X拉伸，右条自动跟随。");
            } catch (e) {
                setStatus("出错: " + e.toString());
                alert("九宫格拉伸: " + e.toString());
            }
        };

        win.layout.layout(true);
        return win;
    }

    if (!__nsSkipUI) {
        var ui = buildUI(thisObj);
        if (ui !== null && ui instanceof Window) {
            ui.center();
            ui.show();
        }
    }
})(this);
