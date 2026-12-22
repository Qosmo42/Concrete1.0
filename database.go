package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"net/url"
	"path/filepath"
	"strings"

	_ "modernc.org/sqlite"
)

const schema = `
CREATE TABLE IF NOT EXISTS users (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id INTEGER NOT NULL UNIQUE CHECK(id > 0)
);
CREATE TABLE IF NOT EXISTS tokens (
    hash TEXT PRIMARY KEY CHECK(length(hash) = 64),
    user_id INTEGER NOT NULL REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS tokens_user_id ON tokens(user_id);
CREATE TABLE IF NOT EXISTS follows (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    follower INTEGER NOT NULL REFERENCES users(id),
    followed INTEGER NOT NULL REFERENCES users(id),
    UNIQUE(follower, followed), CHECK(follower <> followed)
);
CREATE INDEX IF NOT EXISTS follows_followed_follower ON follows(followed, follower);
CREATE TABLE IF NOT EXISTS posts (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    id INTEGER NOT NULL UNIQUE CHECK(id > 0),
    author INTEGER NOT NULL REFERENCES users(id),
    body TEXT NOT NULL,
    private INTEGER NOT NULL CHECK(private IN (0,1))
);
CREATE INDEX IF NOT EXISTS posts_author_seq ON posts(author, seq DESC);
CREATE TABLE IF NOT EXISTS likes (
    seq INTEGER PRIMARY KEY AUTOINCREMENT,
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id),
    UNIQUE(post_id, user_id)
);
CREATE TRIGGER IF NOT EXISTS likes_private_guard
BEFORE INSERT ON likes
WHEN EXISTS (SELECT 1 FROM posts WHERE id=NEW.post_id AND private=1 AND author<>NEW.user_id)
BEGIN SELECT RAISE(ABORT, 'private post'); END;
CREATE TABLE IF NOT EXISTS metadata (key TEXT PRIMARY KEY, value TEXT NOT NULL);
`

type database struct{ conn *sql.DB }

func (d *database) Close() error { return d.conn.Close() }

func (d *database) visitFollowers(author uint64, visit func(uint64)) error {
	rows, err := d.conn.Query("SELECT follower FROM follows WHERE followed=?", author)
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		var viewer uint64
		if err := rows.Scan(&viewer); err != nil {
			return err
		}
		visit(viewer)
	}
	return rows.Err()
}

type dbEdge struct {
	Follower uint64 `json:"follower"`
	Followed uint64 `json:"followed"`
}
type dbPost struct {
	ID          uint64   `json:"id"`
	Author      uint64   `json:"author"`
	Body        string   `json:"body"`
	PrivatePost bool     `json:"privatePost"`
	Likes       []uint64 `json:"likes"`
}
type dbState struct {
	Users   []uint64 `json:"users"`
	Follows []dbEdge `json:"follows"`
	Posts   []dbPost `json:"posts"`
}

func openDatabase(path string) (*database, error) {
	abs, err := filepath.Abs(path)
	if err != nil {
		return nil, err
	}
	filePath := filepath.ToSlash(abs)
	if !strings.HasPrefix(filePath, "/") {
		filePath = "/" + filePath
	}
	uri := url.URL{Scheme: "file", Path: filePath}
	uri.RawQuery = url.Values{"_pragma": {"foreign_keys(1)", "busy_timeout(5000)", "synchronous(FULL)", "trusted_schema(OFF)"}}.Encode()
	conn, err := sql.Open("sqlite", uri.String())
	if err != nil {
		return nil, err
	}
	conn.SetMaxOpenConns(1)
	if _, err = conn.Exec("PRAGMA journal_mode=WAL"); err != nil {
		conn.Close()
		return nil, err
	}
	if _, err = conn.Exec(schema); err != nil {
		conn.Close()
		return nil, err
	}
	return &database{conn}, nil
}

func (d *database) initialized() (bool, error) {
	var version string
	err := d.conn.QueryRow("SELECT value FROM metadata WHERE key='schema'").Scan(&version)
	if err == sql.ErrNoRows {
		return false, nil
	}
	if err != nil {
		return false, err
	}
	if version != "1" {
		return false, fmt.Errorf("unsupported DB version %s", version)
	}
	return true, nil
}

func (d *database) seed(s snapshot) error {
	var state dbState
	if err := json.Unmarshal(s.State, &state); err != nil {
		return err
	}
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	for i := len(state.Users) - 1; i >= 0; i-- {
		if _, err = tx.Exec("INSERT INTO users(id) VALUES(?)", state.Users[i]); err != nil {
			return err
		}
	}
	for hash, id := range s.Tokens {
		if _, err = tx.Exec("INSERT INTO tokens(hash,user_id) VALUES(?,?)", hash, id); err != nil {
			return err
		}
	}
	for i := len(state.Follows) - 1; i >= 0; i-- {
		e := state.Follows[i]
		if _, err = tx.Exec("INSERT INTO follows(follower,followed) VALUES(?,?)", e.Follower, e.Followed); err != nil {
			return err
		}
	}
	for i := len(state.Posts) - 1; i >= 0; i-- {
		p := state.Posts[i]
		if _, err = tx.Exec("INSERT INTO posts(id,author,body,private) VALUES(?,?,?,?)", p.ID, p.Author, p.Body, p.PrivatePost); err != nil {
			return err
		}
		for j := len(p.Likes) - 1; j >= 0; j-- {
			if _, err = tx.Exec("INSERT INTO likes(post_id,user_id) VALUES(?,?)", p.ID, p.Likes[j]); err != nil {
				return err
			}
		}
	}
	if _, err = tx.Exec("INSERT INTO metadata(key,value) VALUES('schema','1')"); err != nil {
		return err
	}
	return tx.Commit()
}

// readRows scans one result set within the consistent snapshot transaction.
func readRows(rows *sql.Rows, err error, scan func(*sql.Rows) error) error {
	if err != nil {
		return err
	}
	defer rows.Close()
	for rows.Next() {
		if err := scan(rows); err != nil {
			return err
		}
	}
	return rows.Err()
}

func (d *database) snapshot() (snapshot, error) {
	tx, err := d.conn.Begin()
	if err != nil {
		return snapshot{}, err
	}
	defer tx.Rollback()
	state := dbState{Users: []uint64{}, Follows: []dbEdge{}, Posts: []dbPost{}}
	tokens := map[string]uint64{}
	rows, err := tx.Query("SELECT id FROM users ORDER BY seq DESC")
	err = readRows(rows, err, func(r *sql.Rows) error {
		var id uint64
		if err := r.Scan(&id); err != nil {
			return err
		}
		state.Users = append(state.Users, id)
		return nil
	})
	if err != nil {
		return snapshot{}, err
	}
	rows, err = tx.Query("SELECT hash,user_id FROM tokens")
	err = readRows(rows, err, func(r *sql.Rows) error {
		var hash string
		var id uint64
		if err := r.Scan(&hash, &id); err != nil {
			return err
		}
		tokens[hash] = id
		return nil
	})
	if err != nil {
		return snapshot{}, err
	}
	rows, err = tx.Query("SELECT follower,followed FROM follows ORDER BY seq DESC")
	err = readRows(rows, err, func(r *sql.Rows) error {
		var edge dbEdge
		if err := r.Scan(&edge.Follower, &edge.Followed); err != nil {
			return err
		}
		state.Follows = append(state.Follows, edge)
		return nil
	})
	if err != nil {
		return snapshot{}, err
	}
	indices := make(map[uint64]int)
	rows, err = tx.Query("SELECT id,author,body,private FROM posts ORDER BY seq DESC")
	err = readRows(rows, err, func(r *sql.Rows) error {
		p := dbPost{Likes: []uint64{}}
		if err := r.Scan(&p.ID, &p.Author, &p.Body, &p.PrivatePost); err != nil {
			return err
		}
		indices[p.ID] = len(state.Posts)
		state.Posts = append(state.Posts, p)
		return nil
	})
	if err != nil {
		return snapshot{}, err
	}
	rows, err = tx.Query("SELECT post_id,user_id FROM likes ORDER BY seq DESC")
	err = readRows(rows, err, func(r *sql.Rows) error {
		var id, user uint64
		if err := r.Scan(&id, &user); err != nil {
			return err
		}
		i, ok := indices[id]
		if !ok {
			return fmt.Errorf("orphan like for post %d", id)
		}
		state.Posts[i].Likes = append(state.Posts[i].Likes, user)
		return nil
	})
	if err != nil {
		return snapshot{}, err
	}
	if err := tx.Commit(); err != nil {
		return snapshot{}, err
	}
	raw, err := json.Marshal(state)
	return snapshot{State: raw, Tokens: tokens}, err
}

func (d *database) persist(c command, hash string) error {
	tx, err := d.conn.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	switch c.Action {
	case "register":
		if hash == "" {
			return fmt.Errorf("missing token hash")
		}
		if _, err = tx.Exec("INSERT INTO users(id) VALUES(?)", c.Actor); err == nil {
			_, err = tx.Exec("INSERT INTO tokens(hash,user_id) VALUES(?,?)", hash, c.Actor)
		}
	case "follow":
		_, err = tx.Exec("INSERT INTO follows(follower,followed) VALUES(?,?) ON CONFLICT(follower,followed) DO NOTHING", c.Actor, c.Target)
	case "unfollow":
		_, err = tx.Exec("DELETE FROM follows WHERE follower=? AND followed=?", c.Actor, c.Target)
	case "post":
		_, err = tx.Exec("INSERT INTO posts(id,author,body,private) VALUES(?,?,?,?)", c.Target, c.Actor, c.Body, c.PrivatePost)
	case "delete":
		var result sql.Result
		result, err = tx.Exec("DELETE FROM posts WHERE id=? AND author=?", c.Target, c.Actor)
		if err == nil {
			var count int64
			count, err = result.RowsAffected()
			if err == nil && count != 1 {
				err = fmt.Errorf("expected one deleted post")
			}
		}
	case "like":
		_, err = tx.Exec("INSERT INTO likes(post_id,user_id) VALUES(?,?) ON CONFLICT(post_id,user_id) DO NOTHING", c.Target, c.Actor)
	case "unlike":
		_, err = tx.Exec("DELETE FROM likes WHERE post_id=? AND user_id=?", c.Target, c.Actor)
	default:
		return fmt.Errorf("unknown command %q", c.Action)
	}
	if err != nil {
		return err
	}
	return tx.Commit()
}

func databasePath(legacyPath string) string {
	if strings.HasSuffix(legacyPath, ".json") {
		return strings.TrimSuffix(legacyPath, ".json") + ".db"
	}
	return legacyPath + ".db"
}

func (d *database) following(viewer uint64) ([]uint64, error) {
	rows, err := d.conn.Query("SELECT followed FROM follows WHERE follower=? ORDER BY seq DESC", viewer)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	ids := []uint64{}
	for rows.Next() {
		var id uint64
		if err := rows.Scan(&id); err != nil {
			return nil, err
		}
		ids = append(ids, id)
	}
	return ids, rows.Err()
}

const maxAccountTokens = 16

func (d *database) issueToken(user uint64, hash string) (bool, error) {
	result, err := d.conn.Exec("INSERT INTO tokens(hash,user_id) SELECT ?,? WHERE (SELECT COUNT(*) FROM tokens WHERE user_id=?) < ?", hash, user, user, maxAccountTokens)
	if err != nil {
		return false, err
	}
	count, err := result.RowsAffected()
	return count == 1, err
}

func (d *database) revokeOtherTokens(user uint64, keepHash string) error {
	_, err := d.conn.Exec("DELETE FROM tokens WHERE user_id=? AND hash<>?", user, keepHash)
	return err
}

func (d *database) postForViewer(viewer, id uint64) (dbPost, bool, error) {
	var p dbPost
	err := d.conn.QueryRow("SELECT p.id,p.author,p.body,p.private FROM posts p WHERE p.id=? AND (p.author=? OR (p.private=0 AND EXISTS(SELECT 1 FROM follows f WHERE f.follower=? AND f.followed=p.author)))", id, viewer, viewer).Scan(&p.ID, &p.Author, &p.Body, &p.PrivatePost)
	if err == sql.ErrNoRows {
		return p, false, nil
	}
	return p, err == nil, err
}
