"""Fixed R043 accepted note-projection oracle; independent of the builder."""

REMOVED = frozenset(
    [
        '裁判所等の公表メタデータ由来（知識グラフ）',
        '知識グラフの機械抽出・分類結果。原本未照合',
        '知識グラフの照合・推定結果',
        '判断・原審・審決の適用等を含む機械推定。裁判所判断と断定しない',
        '争点関連法条（機械抽出）',
        '知識グラフに記録された品質情報。本製品の検出結果ではない',
        '知識グラフ由来。原本未照合',
        '判例変更を述べた文の機械抽出。判例の効力は原本で確認',
        '変更した先例（機械抽出、原本要確認）',
        '当該判例を変更したとされる判例（原本要確認）',
        '変更対象事件（機械抽出、原本要確認）',
        '知識グラフの用語関係',
        '罪名から補った推定、実際の適用条文ではない',
        '裁判所PDFへの照合情報なし',
    ]
)


def retained_note(note):
    lines = []
    for line in note.split('\n'):
        values = [x for x in line.split(' / ') if x not in REMOVED]
        if values:
            lines.append(' / '.join(values))
    return '\n'.join(lines)
