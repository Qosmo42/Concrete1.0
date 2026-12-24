package main

import (
	"archive/zip"
	"bufio"
	"crypto/sha256"
	"encoding/json"
	"encoding/xml"
	"flag"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"time"
)

type ConvertItem struct {
	SourceFile   string   `json:"source_file"`
	MarkdownFile string   `json:"markdown_file"`
	Images       []string `json:"images"`
}

type PatentRecord struct {
	PublicationNumber string   `json:"publication_number"`
	Title             string   `json:"title"`
	Applicant         string   `json:"applicant,omitempty"`
	PublicationDate   string   `json:"publication_date,omitempty"`
	Abstract          string   `json:"abstract,omitempty"`
	Source            string   `json:"source,omitempty"`
	MatchedChunks     []string `json:"matched_chunks,omitempty"`
	Score             int      `json:"score"`
}

type IterLogEntry struct {
	Timestamp        string   `json:"timestamp"`
	Action           string   `json:"action"`
	BaseVersion      string   `json:"base_version,omitempty"`
	NewVersion       string   `json:"new_version"`
	Summary          string   `json:"summary"`
	AffectedSections []string `json:"affected_sections,omitempty"`
}

func main() {
	if len(os.Args) < 2 {
		printUsage()
		os.Exit(1)
	}
	sub := os.Args[1]
	switch sub {
	case "convert":
		cmdConvert(os.Args[2:])
	case "search-cnipa":
		cmdSearchCNIPA(os.Args[2:])
	case "merge-search":
		cmdMergeSearch(os.Args[2:])
	case "build-docx":
		cmdBuildDocx(os.Args[2:])
	case "log-iter":
		cmdLogIter(os.Args[2:])
	default:
		printUsage()
		os.Exit(1)
	}
}

func printUsage() {
	fmt.Println("Usage: patent-tool <convert|search-cnipa|merge-search|build-docx|log-iter> [flags]")
}

func cmdConvert(args []string) {
	fs := flag.NewFlagSet("convert", flag.ExitOnError)
	input := fs.String("input", "", "Input .docx/.pptx file or directory")
	outDir := fs.String("out-dir", "_patent_work/converted", "Output directory")
	fs.Parse(args)

	if *input == "" {
		fmt.Fprintln(os.Stderr, "--input is required")
		os.Exit(1)
	}
	_ = os.MkdirAll(*outDir, 0755)
	imgRoot := filepath.Join(*outDir, "images")
	_ = os.MkdirAll(imgRoot, 0755)

	var files []string
	info, err := os.Stat(*input)
	if err != nil {
		fmt.Fprintf(os.Stderr, "stat error: %v\n", err)
		os.Exit(1)
	}
	if info.IsDir() {
		_ = filepath.Walk(*input, func(p string, fi os.FileInfo, e error) error {
			if e == nil && !fi.IsDir() {
				ext := strings.ToLower(filepath.Ext(p))
				if ext == ".docx" || ext == ".pptx" {
					files = append(files, p)
				}
			}
			return nil
		})
	} else {
		files = append(files, *input)
	}

	var manifest []ConvertItem
	for _, f := range files {
		ext := strings.ToLower(filepath.Ext(f))
		base := strings.TrimSuffix(filepath.Base(f), filepath.Ext(f))
		mdPath := filepath.Join(*outDir, base+".md")
		subImgDir := filepath.Join(imgRoot, base)
		_ = os.MkdirAll(subImgDir, 0755)

		var mdText string
		var imgs []string
		if ext == ".docx" {
			mdText, imgs, err = extractOOXML(f, subImgDir, "word/document.xml", "word/media/")
		} else if ext == ".pptx" {
			mdText, imgs, err = extractPPTX(f, subImgDir)
		}
		if err != nil {
			fmt.Fprintf(os.Stderr, "convert %s failed: %v\n", f, err)
			continue
		}
		_ = os.WriteFile(mdPath, []byte(mdText), 0644)
		manifest = append(manifest, ConvertItem{
			SourceFile:   f,
			MarkdownFile: mdPath,
			Images:       imgs,
		})
	}
	raw, _ := json.MarshalIndent(manifest, "", "  ")
	_ = os.WriteFile(filepath.Join(*outDir, "convert_manifest.json"), raw, 0644)
	fmt.Printf("Converted %d file(s) -> %s\n", len(manifest), *outDir)
}

func extractOOXML(zipPath, imgDir, xmlEntry, mediaPrefix string) (string, []string, error) {
	r, err := zip.OpenReader(zipPath)
	if err != nil {
		return "", nil, err
	}
	defer r.Close()

	var imgs []string
	var bodyText strings.Builder
	for _, f := range r.File {
		if strings.HasPrefix(f.Name, mediaPrefix) && !strings.HasSuffix(f.Name, "/") {
			outImg := filepath.Join(imgDir, filepath.Base(f.Name))
			if rc, err := f.Open(); err == nil {
				if out, err := os.Create(outImg); err == nil {
					_, _ = io.Copy(out, rc)
					_ = out.Close()
					imgs = append(imgs, outImg)
				}
				_ = rc.Close()
			}
		}
		if f.Name == xmlEntry {
			if rc, err := f.Open(); err == nil {
				bodyText.WriteString(parseXMLTextBlocks(rc))
				_ = rc.Close()
			}
		}
	}
	return bodyText.String(), imgs, nil
}

func extractPPTX(zipPath, imgDir string) (string, []string, error) {
	r, err := zip.OpenReader(zipPath)
	if err != nil {
		return "", nil, err
	}
	defer r.Close()

	var imgs []string
	var slides []*zip.File
	for _, f := range r.File {
		if strings.HasPrefix(f.Name, "ppt/media/") && !strings.HasSuffix(f.Name, "/") {
			outImg := filepath.Join(imgDir, filepath.Base(f.Name))
			if rc, err := f.Open(); err == nil {
				if out, err := os.Create(outImg); err == nil {
					_, _ = io.Copy(out, rc)
					_ = out.Close()
					imgs = append(imgs, outImg)
				}
				_ = rc.Close()
			}
		}
		if strings.HasPrefix(f.Name, "ppt/slides/slide") && strings.HasSuffix(f.Name, ".xml") {
			slides = append(slides, f)
		}
	}
	sort.Slice(slides, func(i, j int) bool { return slides[i].Name < slides[j].Name })
	var sb strings.Builder
	for idx, s := range slides {
		sb.WriteString(fmt.Sprintf("\n## Slide %d\n\n", idx+1))
		if rc, err := s.Open(); err == nil {
			sb.WriteString(parseXMLTextBlocks(rc))
			_ = rc.Close()
		}
	}
	return sb.String(), imgs, nil
}

func parseXMLTextBlocks(r io.Reader) string {
	dec := xml.NewDecoder(r)
	var sb strings.Builder
	var cur strings.Builder
	for {
		tok, err := dec.Token()
		if err != nil {
			break
		}
		switch t := tok.(type) {
		case xml.StartElement:
			if t.Name.Local == "p" {
				cur.Reset()
			}
		case xml.CharData:
			cur.Write(t)
		case xml.EndElement:
			if t.Name.Local == "p" {
				line := strings.TrimSpace(cur.String())
				if line != "" {
					sb.WriteString(line)
					sb.WriteString("\n\n")
				}
				cur.Reset()
			}
		}
	}
	return sb.String()
}

func cmdSearchCNIPA(args []string) {
	fs := flag.NewFlagSet("search-cnipa", flag.ExitOnError)
	queriesFile := fs.String("queries-file", "", "JSON file of query chunks")
	outPath := fs.String("out", "_patent_work/prior_art_merged.json", "Output merged JSON")
	fs.Parse(args)

	if *queriesFile == "" {
		fmt.Fprintln(os.Stderr, "--queries-file is required")
		os.Exit(1)
	}
	raw, err := os.ReadFile(*queriesFile)
	if err != nil {
		fmt.Fprintf(os.Stderr, "read queries error: %v\n", err)
		os.Exit(1)
	}
	var chunks []string
	if err := json.Unmarshal(raw, &chunks); err != nil {
		fmt.Fprintf(os.Stderr, "parse queries json error: %v\n", err)
		os.Exit(1)
	}

	client := &http.Client{Timeout: 12 * time.Second}
	gateHit := false
	for _, q := range chunks {
		reqURL := "https://epub.cnipa.gov.cn/Search?strWhere=" + url.QueryEscape(q)
		resp, err := client.Get(reqURL)
		if err != nil {
			continue
		}
		bodyBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 8192))
		_ = resp.Body.Close()
		body := strings.ToLower(string(bodyBytes))
		if resp.StatusCode == 403 || resp.StatusCode == 429 ||
			strings.Contains(body, "captcha") || strings.Contains(body, "验证码") {
			gateHit = true
			break
		}
	}

	result := map[string]interface{}{
		"status":  "NO_DIRECT_API_ACCESS",
		"chunks":  chunks,
		"records": []PatentRecord{},
		"message": "CNIPA 公开页未开放免鉴权 JSON 接口或触发访问限制，请按合规降级路径使用 search_web 或用户浏览器检索后调用 merge-search 合并。",
	}
	if gateHit {
		result["status"] = "GATE_DETECTED"
	}
	_ = os.MkdirAll(filepath.Dir(*outPath), 0755)
	outRaw, _ := json.MarshalIndent(result, "", "  ")
	_ = os.WriteFile(*outPath, outRaw, 0644)
	fmt.Println(string(outRaw))
}

func cmdMergeSearch(args []string) {
	fs := flag.NewFlagSet("merge-search", flag.ExitOnError)
	inputs := fs.String("inputs", "", "Comma-separated JSON files containing PatentRecord arrays")
	outPath := fs.String("out", "_patent_work/prior_art_merged.json", "Output merged JSON")
	fs.Parse(args)

	if *inputs == "" {
		fmt.Fprintln(os.Stderr, "--inputs is required")
		os.Exit(1)
	}
	merged := map[string]*PatentRecord{}
	reSpace := regexp.MustCompile(`\s+`)
	for _, p := range strings.Split(*inputs, ",") {
		p = strings.TrimSpace(p)
		if p == "" {
			continue
		}
		raw, err := os.ReadFile(p)
		if err != nil {
			continue
		}
		var recs []PatentRecord
		if err := json.Unmarshal(raw, &recs); err != nil {
			continue
		}
		for _, r := range recs {
			key := strings.ToUpper(strings.TrimSpace(r.PublicationNumber))
			if key == "" {
				normTitle := strings.ToLower(reSpace.ReplaceAllString(strings.TrimSpace(r.Title), ""))
				sum := sha256.Sum256([]byte(normTitle))
				key = fmt.Sprintf("TITLE_%x", sum[:6])
			}
			if existing, ok := merged[key]; ok {
				existing.Score += 1
				existing.MatchedChunks = append(existing.MatchedChunks, r.MatchedChunks...)
			} else {
				copyRec := r
				if copyRec.Score == 0 {
					copyRec.Score = 1
				}
				merged[key] = &copyRec
			}
		}
	}
	var list []PatentRecord
	for _, v := range merged {
		list = append(list, *v)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].Score > list[j].Score })
	_ = os.MkdirAll(filepath.Dir(*outPath), 0755)
	outRaw, _ := json.MarshalIndent(map[string]interface{}{
		"status":  "MERGED",
		"count":   len(list),
		"records": list,
	}, "", "  ")
	_ = os.WriteFile(*outPath, outRaw, 0644)
	fmt.Printf("Merged %d unique patent records -> %s\n", len(list), *outPath)
}

func cmdBuildDocx(args []string) {
	exeDir, _ := os.Executable()
	script := filepath.Join(filepath.Dir(exeDir), "build_disclosure_docx.py")
	cmdArgs := append([]string{script}, args...)
	cmd := exec.Command("python", cmdArgs...)
	cmd.Stdout = os.Stdout
	cmd.Stderr = os.Stderr
	if err := cmd.Run(); err != nil {
		os.Exit(1)
	}
}

func cmdLogIter(args []string) {
	fs := flag.NewFlagSet("log-iter", flag.ExitOnError)
	logDir := fs.String("log-dir", "_patent_work", "Directory for iteration logs")
	action := fs.String("action", "init", "init|merge|correct")
	baseVer := fs.String("base", "", "Base version filename")
	newVer := fs.String("new", "", "New version filename")
	summary := fs.String("summary", "", "Change summary")
	sections := fs.String("sections", "", "Comma-separated affected sections")
	fs.Parse(args)

	_ = os.MkdirAll(*logDir, 0755)
	var secList []string
	for _, s := range strings.Split(*sections, ",") {
		s = strings.TrimSpace(s)
		if s != "" {
			secList = append(secList, s)
		}
	}
	entry := IterLogEntry{
		Timestamp:        time.Now().Format("2006-01-02 15:04:05"),
		Action:           *action,
		BaseVersion:      *baseVer,
		NewVersion:       *newVer,
		Summary:          *summary,
		AffectedSections: secList,
	}
	jsonlPath := filepath.Join(*logDir, "iteration_log.jsonl")
	f, err := os.OpenFile(jsonlPath, os.O_CREATE|os.O_WRONLY|os.O_APPEND, 0644)
	if err == nil {
		w := bufio.NewWriter(f)
		b, _ := json.Marshal(entry)
		_, _ = w.Write(b)
		_, _ = w.WriteString("\n")
		_ = w.Flush()
		_ = f.Close()
	}
	fmt.Printf("Logged iteration [%s] -> %s\n", *action, jsonlPath)
}
