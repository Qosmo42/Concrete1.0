package apk

import (
	"archive/zip"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"unicode/utf16"

	"github.com/SHXZ-OSS/Cast/logger"
)

const (
	maxManifestBytes = 4 * 1024 * 1024

	resStringPoolType      = 0x0001
	resXMLType             = 0x0003
	resXMLResourceMapType  = 0x0180
	resXMLStartElementType = 0x0102

	stringPoolUTF8Flag = 1 << 8

	attrResVersionCode      = 0x0101021b
	attrResVersionName      = 0x0101021c
	attrResVersionCodeMajor = 0x01010576

	typedValueString = 0x03
	typedValueIntDec = 0x10
	typedValueIntHex = 0x11
)

// ManifestInfo APK AndroidManifest.xml 解析结果
type ManifestInfo struct {
	PackageName string
	VersionCode int
	VersionName string
}

// ParseFile 从本地 APK 文件读取并解析 AndroidManifest.xml
func ParseFile(path string) (ManifestInfo, error) {
	zr, err := zip.OpenReader(path)
	if err != nil {
		return ManifestInfo{}, fmt.Errorf("无效的 APK 压缩包: %w", err)
	}
	defer func() {
		if closeErr := zr.Close(); closeErr != nil {
			logger.Debugf("关闭 APK 压缩包失败: %v", closeErr)
		}
	}()

	for _, f := range zr.File {
		if f.Name != "AndroidManifest.xml" {
			continue
		}
		rc, openErr := f.Open()
		if openErr != nil {
			return ManifestInfo{}, fmt.Errorf("无法读取 AndroidManifest.xml: %w", openErr)
		}
		raw, readErr := io.ReadAll(io.LimitReader(rc, maxManifestBytes+1))
		closeErr := rc.Close()
		if readErr != nil {
			return ManifestInfo{}, fmt.Errorf("读取 AndroidManifest.xml 失败: %w", readErr)
		}
		if closeErr != nil {
			return ManifestInfo{}, fmt.Errorf("关闭 AndroidManifest.xml 失败: %w", closeErr)
		}
		if len(raw) > maxManifestBytes {
			return ManifestInfo{}, errors.New("AndroidManifest.xml 体积异常")
		}
		return ParseAXML(raw)
	}
	return ManifestInfo{}, errors.New("APK 缺少 AndroidManifest.xml")
}

// ParseAXML 解析二进制 AXML 格式的 AndroidManifest.xml
func ParseAXML(data []byte) (ManifestInfo, error) {
	if len(data) < 8 {
		return ManifestInfo{}, errors.New("AXML 数据不完整")
	}
	if binary.LittleEndian.Uint16(data[0:2]) != resXMLType {
		return ManifestInfo{}, errors.New("AndroidManifest.xml 不是有效的 AXML 格式")
	}
	headerSize := int(binary.LittleEndian.Uint16(data[2:4]))
	if headerSize < 8 || headerSize > len(data) {
		return ManifestInfo{}, errors.New("AXML 文件头无效")
	}

	var stringsPool []string
	var resIDs []uint32

	offset := headerSize
	for offset+8 <= len(data) {
		chunkType := binary.LittleEndian.Uint16(data[offset : offset+2])
		chunkHeaderSize := int(binary.LittleEndian.Uint16(data[offset+2 : offset+4]))
		chunkSize := int(binary.LittleEndian.Uint32(data[offset+4 : offset+8]))
		if chunkHeaderSize < 8 || chunkSize < chunkHeaderSize || offset+chunkSize > len(data) {
			return ManifestInfo{}, errors.New("AXML 块长度无效")
		}

		chunk := data[offset : offset+chunkSize]
		switch chunkType {
		case resStringPoolType:
			pool, err := parseStringPool(chunk, chunkHeaderSize)
			if err != nil {
				return ManifestInfo{}, err
			}
			stringsPool = pool
		case resXMLResourceMapType:
			resIDs = parseResourceMap(chunk, chunkHeaderSize)
		case resXMLStartElementType:
			info, matched, err := parseManifestStartElement(chunk, chunkHeaderSize, stringsPool, resIDs)
			if err != nil {
				return ManifestInfo{}, err
			}
			if matched {
				return info, nil
			}
		}
		offset += chunkSize
	}

	return ManifestInfo{}, errors.New("AndroidManifest.xml 中未找到 manifest 节点")
}

func parseStringPool(chunk []byte, headerSize int) ([]string, error) {
	if len(chunk) < 28 || headerSize > len(chunk) {
		return nil, errors.New("AXML 字符串池头无效")
	}
	stringCount := int(binary.LittleEndian.Uint32(chunk[8:12]))
	flags := binary.LittleEndian.Uint32(chunk[16:20])
	stringsStart := int(binary.LittleEndian.Uint32(chunk[20:24]))
	isUTF8 := (flags & stringPoolUTF8Flag) != 0

	offsetsEnd := headerSize + stringCount*4
	if stringCount < 0 || offsetsEnd > len(chunk) || stringsStart > len(chunk) {
		return nil, errors.New("AXML 字符串池偏移表越界")
	}

	result := make([]string, stringCount)
	for i := range stringCount {
		rel := int(binary.LittleEndian.Uint32(chunk[headerSize+i*4 : headerSize+(i+1)*4]))
		pos := stringsStart + rel
		if pos < stringsStart || pos >= len(chunk) {
			return nil, errors.New("AXML 字符串偏移越界")
		}
		var err error
		if isUTF8 {
			result[i], err = decodeUTF8String(chunk, pos)
		} else {
			result[i], err = decodeUTF16String(chunk, pos)
		}
		if err != nil {
			return nil, err
		}
	}
	return result, nil
}

func decodeUTF8String(chunk []byte, pos int) (string, error) {
	_, next, ok := readUTF8Length(chunk, pos)
	if !ok {
		return "", errors.New("AXML UTF-8 字符长度无效")
	}
	byteLen, start, ok := readUTF8Length(chunk, next)
	if !ok || start+byteLen > len(chunk) {
		return "", errors.New("AXML UTF-8 字符串越界")
	}
	return string(chunk[start : start+byteLen]), nil
}

func readUTF8Length(chunk []byte, pos int) (int, int, bool) {
	if pos >= len(chunk) {
		return 0, 0, false
	}
	first := int(chunk[pos])
	if (first & 0x80) == 0 {
		return first, pos + 1, true
	}
	if pos+1 >= len(chunk) {
		return 0, 0, false
	}
	length := ((first & 0x7f) << 8) | int(chunk[pos+1])
	return length, pos + 2, true
}

func decodeUTF16String(chunk []byte, pos int) (string, error) {
	if pos+2 > len(chunk) {
		return "", errors.New("AXML UTF-16 长度无效")
	}
	first := int(binary.LittleEndian.Uint16(chunk[pos : pos+2]))
	start := pos + 2
	charLen := first
	if (first & 0x8000) != 0 {
		if pos+4 > len(chunk) {
			return "", errors.New("AXML UTF-16 扩展长度无效")
		}
		low := int(binary.LittleEndian.Uint16(chunk[pos+2 : pos+4]))
		charLen = ((first & 0x7fff) << 16) | low
		start = pos + 4
	}
	byteLen := charLen * 2
	if start+byteLen > len(chunk) {
		return "", errors.New("AXML UTF-16 字符串越界")
	}
	units := make([]uint16, charLen)
	for i := range charLen {
		units[i] = binary.LittleEndian.Uint16(chunk[start+i*2 : start+(i+1)*2])
	}
	return string(utf16.Decode(units)), nil
}

func parseResourceMap(chunk []byte, headerSize int) []uint32 {
	if headerSize >= len(chunk) {
		return nil
	}
	count := (len(chunk) - headerSize) / 4
	ids := make([]uint32, count)
	for i := range count {
		ids[i] = binary.LittleEndian.Uint32(chunk[headerSize+i*4 : headerSize+(i+1)*4])
	}
	return ids
}

func parseManifestStartElement(
	chunk []byte,
	headerSize int,
	stringsPool []string,
	resIDs []uint32,
) (ManifestInfo, bool, error) {
	if headerSize+20 > len(chunk) {
		return ManifestInfo{}, false, errors.New("AXML 节点头不完整")
	}
	nameIdx := int(int32(binary.LittleEndian.Uint32(chunk[headerSize+4 : headerSize+8])))
	if nameIdx < 0 || nameIdx >= len(stringsPool) || stringsPool[nameIdx] != "manifest" {
		return ManifestInfo{}, false, nil
	}

	attrStart := int(binary.LittleEndian.Uint16(chunk[headerSize+8 : headerSize+10]))
	attrSize := int(binary.LittleEndian.Uint16(chunk[headerSize+10 : headerSize+12]))
	attrCount := int(binary.LittleEndian.Uint16(chunk[headerSize+12 : headerSize+14]))
	if attrSize < 20 {
		return ManifestInfo{}, false, errors.New("AXML 属性大小无效")
	}

	var info ManifestInfo
	var versionCodeLow uint32
	var versionCodeMajor uint32
	hasVersionCode := false

	attrBase := headerSize + attrStart
	for i := range attrCount {
		pos := attrBase + i*attrSize
		if pos+20 > len(chunk) {
			return ManifestInfo{}, false, errors.New("AXML 属性越界")
		}
		attrNameIdx := int(int32(binary.LittleEndian.Uint32(chunk[pos+4 : pos+8])))
		rawValIdx := int(int32(binary.LittleEndian.Uint32(chunk[pos+8 : pos+12])))
		dataType := chunk[pos+15]
		dataVal := binary.LittleEndian.Uint32(chunk[pos+16 : pos+20])

		attrName := ""
		if attrNameIdx >= 0 && attrNameIdx < len(stringsPool) {
			attrName = stringsPool[attrNameIdx]
		}
		var resID uint32
		if attrNameIdx >= 0 && attrNameIdx < len(resIDs) {
			resID = resIDs[attrNameIdx]
		}

		switch {
		case attrName == "package":
			info.PackageName = resolveAttrString(stringsPool, rawValIdx, dataType, dataVal)
		case resID == attrResVersionCode || attrName == "versionCode":
			if dataType == typedValueIntDec || dataType == typedValueIntHex {
				versionCodeLow = dataVal
				hasVersionCode = true
			}
		case resID == attrResVersionCodeMajor || attrName == "versionCodeMajor":
			if dataType == typedValueIntDec || dataType == typedValueIntHex {
				versionCodeMajor = dataVal
			}
		case resID == attrResVersionName || attrName == "versionName":
			info.VersionName = resolveAttrString(stringsPool, rawValIdx, dataType, dataVal)
		}
	}

	if hasVersionCode {
		if versionCodeMajor != 0 {
			info.VersionCode = int((uint64(versionCodeMajor) << 32) | uint64(versionCodeLow))
		} else {
			info.VersionCode = int(int32(versionCodeLow))
		}
	}
	if info.PackageName == "" {
		return ManifestInfo{}, false, errors.New("AndroidManifest.xml 缺少包名 (package)")
	}
	if info.VersionCode <= 0 {
		return ManifestInfo{}, false, errors.New("AndroidManifest.xml 缺少有效的 versionCode")
	}
	if info.VersionName == "" {
		return ManifestInfo{}, false, errors.New("AndroidManifest.xml 缺少有效的 versionName")
	}
	return info, true, nil
}

func resolveAttrString(pool []string, rawValIdx int, dataType byte, dataVal uint32) string {
	if rawValIdx >= 0 && rawValIdx < len(pool) {
		return pool[rawValIdx]
	}
	if dataType == typedValueString {
		idx := int(dataVal)
		if idx >= 0 && idx < len(pool) {
			return pool[idx]
		}
	}
	return ""
}
