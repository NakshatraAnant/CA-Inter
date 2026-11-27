// IndexedDB schema with versioned migrations.
// Academic stores are read-only source content (replaced wholesale on a data-version change).
// User stores hold the student's own progress and are never touched by academic imports.
export const DB_NAME = 'ca-mastery';
export const DB_VERSION = 2;

export const ACADEMIC_STORES = ['meta', 'chapters', 'questions', 'mocks', 'concepts', 'formulas', 'glossary', 'keywords', 'references'];
export const USER_STORES = ['settings', 'progress', 'attempts', 'quizzes', 'exams', 'revisions', 'mastery', 'mistakes', 'notes', 'bookmarks', 'highlights', 'sessions'];

// Each migration receives (db, tx, oldVersion) and must be idempotent for its own version step.
export const MIGRATIONS = {
  1(db) {
    const mk = (name, opts, indexes = []) => {
      const s = db.objectStoreNames.contains(name) ? null : db.createObjectStore(name, opts);
      if (s) for (const [n, k, o] of indexes) s.createIndex(n, k, o || {});
    };
    // academic (read-only)
    mk('meta', { keyPath: 'key' });
    mk('chapters', { keyPath: 'id' }, [['group', 'group'], ['paper', 'paper']]);
    mk('questions', { keyPath: 'id' }, [['chapterId', 'chapterId'], ['paper', 'paper'], ['group', 'group'], ['type', 'type']]);
    mk('mocks', { keyPath: 'id' }, [['paper', 'paper']]);
    mk('concepts', { keyPath: 'id' }, [['chapterId', 'chapterId']]);
    mk('formulas', { keyPath: 'id' }, [['chapterId', 'chapterId'], ['category', 'category']]);
    mk('glossary', { keyPath: 'id' });
    mk('keywords', { keyPath: 'id' });
    mk('references', { keyPath: 'key' });
    // user
    mk('settings', { keyPath: 'key' });
    mk('progress', { keyPath: 'id' }, [['chapterId', 'chapterId']]);
    mk('attempts', { keyPath: 'id', autoIncrement: true }, [['questionId', 'questionId'], ['chapterId', 'chapterId'], ['at', 'at'], ['kind', 'kind']]);
    mk('quizzes', { keyPath: 'id' }, [['status', 'status'], ['startedAt', 'startedAt']]);
    mk('exams', { keyPath: 'id' }, [['mockId', 'mockId'], ['status', 'status']]);
    mk('revisions', { keyPath: 'id' }, [['nextDue', 'nextDue'], ['status', 'status']]);
    mk('mastery', { keyPath: 'id', autoIncrement: true }, [['topicId', 'topicId'], ['dimension', 'dimension'], ['at', 'at']]);
    mk('mistakes', { keyPath: 'id', autoIncrement: true }, [['questionId', 'questionId'], ['status', 'status'], ['chapterId', 'chapterId'], ['category', 'category']]);
    mk('notes', { keyPath: 'id', autoIncrement: true }, [['chapterId', 'target.chapterId'], ['updatedAt', 'updatedAt']]);
    mk('bookmarks', { keyPath: 'id' }, [['type', 'type'], ['chapterId', 'chapterId']]);
  },
  2(db) {
    // v2: highlights and study sessions (added after v1 shipped internally)
    if (!db.objectStoreNames.contains('highlights')) { const s = db.createObjectStore('highlights', { keyPath: 'id', autoIncrement: true }); s.createIndex('chapterId', 'chapterId'); }
    if (!db.objectStoreNames.contains('sessions')) { const s = db.createObjectStore('sessions', { keyPath: 'id', autoIncrement: true }); s.createIndex('date', 'date'); }
  },
};
