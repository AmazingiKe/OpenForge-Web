// Package radar — 文件扩展名 → 大类映射（构成饼图二级聚合）
//
// 职责: 把扩展名归类成少量「大类」，让前端能做 大类→扩展名 两级展示。
// 场景: CompositionScanner.buildFileTypes 给每个桶打 category。
// 可替换性: 纯查表；新增大类只改这张表，不动扫描逻辑。
package radar

// 大类常量（影视后期 / TD pipeline 场景常见类型）
const (
	catImage     = "image" // 序列帧 / 贴图
	catVideo     = "video" // 成片 / 素材
	catAudio     = "audio"
	catModel     = "model"   // 三维工程 / 模型 / 缓存
	catComp      = "comp"    // 合成工程
	catRender    = "render"  // 渲染中间产物 / 缓存
	catArchive   = "archive" // 压缩包
	catDocument  = "document"
	catCode      = "code"
	catCacheTemp = "cache" // 临时 / 缓存（可清扫信号）
	catOther     = "other"
)

// extCategory 是扩展名 → 大类的唯一映射表。
var extCategory = map[string]string{
	// 图像 / 序列帧
	"exr": catImage, "dpx": catImage, "tif": catImage, "tiff": catImage,
	"png": catImage, "jpg": catImage, "jpeg": catImage, "tga": catImage,
	"hdr": catImage, "psd": catImage, "tx": catImage, "iff": catImage,
	// 视频
	"mov": catVideo, "mp4": catVideo, "mxf": catVideo, "avi": catVideo,
	"mkv": catVideo, "r3d": catVideo, "braw": catVideo, "prores": catVideo,
	// 音频
	"wav": catAudio, "aif": catAudio, "aiff": catAudio, "mp3": catAudio, "flac": catAudio,
	// 三维工程 / 模型
	"ma": catModel, "mb": catModel, "max": catModel, "blend": catModel,
	"c4d": catModel, "hip": catModel, "hipnc": catModel, "fbx": catModel,
	"abc": catModel, "obj": catModel, "usd": catModel, "usda": catModel, "usdc": catModel,
	// 合成
	"nk": catComp, "aep": catComp, "drp": catComp,
	// 渲染中间 / 缓存
	"bgeo": catRender, "vdb": catRender, "ass": catRender, "ifd": catRender,
	"rs": catRender, "ptc": catRender, "bc": catRender,
	// 压缩包
	"zip": catArchive, "rar": catArchive, "7z": catArchive,
	"gz": catArchive, "tar": catArchive, "tgz": catArchive,
	// 文档
	"pdf": catDocument, "doc": catDocument, "docx": catDocument,
	"xls": catDocument, "xlsx": catDocument, "ppt": catDocument, "pptx": catDocument,
	"txt": catDocument, "md": catDocument,
	// 代码 / 脚本
	"py": catCode, "go": catCode, "js": catCode, "ts": catCode,
	"sh": catCode, "json": catCode, "yaml": catCode, "yml": catCode, "xml": catCode,
	// 临时 / 缓存
	"tmp": catCacheTemp, "temp": catCacheTemp, "bak": catCacheTemp,
	"log": catCacheTemp, "swatch": catCacheTemp,
}

// categoryOf 返回扩展名所属大类；未知归 other。
func categoryOf(ext string) string {
	if ext == "" {
		return catOther
	}
	if c, ok := extCategory[ext]; ok {
		return c
	}
	return catOther
}
