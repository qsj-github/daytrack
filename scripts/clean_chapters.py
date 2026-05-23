"""
清理题库 JSON 中的元章节（本章小结、疑难点、全书概括等）

用法:
  python scripts/clean_chapters.py           # 执行清理
  python scripts/clean_chapters.py --dry-run # 预览，不修改文件
"""
import json
import os
import glob
import sys

PATTERNS = ['本章小结', '本章疑难点', '全书概括', '常见问题', '易混淆知识', '本节习题精', '王道训练营', '辅导书使用方法']

QUESTIONS_DIR = os.path.join(os.path.dirname(os.path.dirname(__file__)), 'src', 'data', 'questions')


def should_remove(chapter: str) -> bool:
    for p in PATTERNS:
        if p in chapter:
            return True
    return False


def main():
    dry_run = '--dry-run' in sys.argv

    json_files = sorted(glob.glob(os.path.join(QUESTIONS_DIR, '*.json')))
    total_removed = 0

    for fpath in json_files:
        fname = os.path.basename(fpath)
        with open(fpath, 'r', encoding='utf-8') as f:
            data = json.load(f)

        bad_chapters = set()
        for q in data:
            ch = q.get('chapter', '')
            if should_remove(ch):
                bad_chapters.add(ch)

        if not bad_chapters:
            continue

        before = len(data)
        cleaned = [q for q in data if not should_remove(q.get('chapter', ''))]
        after = len(cleaned)
        total_removed += before - after

        if dry_run:
            print(f'{fname}: 将清理 {before - after} 题 / {before} 题')
            for b in sorted(bad_chapters):
                count = sum(1 for q in data if q.get('chapter', '') == b)
                print(f'    [{count}题] {b}')
        else:
            with open(fpath, 'w', encoding='utf-8') as f:
                json.dump(cleaned, f, ensure_ascii=False, indent=2)
            print(f'{fname}: 已清理 {before - after} 题（剩余 {after} 题）')

    if dry_run:
        print(f'\n总计将清理 {total_removed} 题')
    else:
        print(f'\n总计清理 {total_removed} 题')


if __name__ == '__main__':
    main()
