# 一次性补丁脚本：由 CI 执行后即删除
# 修复 AI 讲解/AI 判「返回不是 JSON」：JSON 模式 + 空 content 自动关思考重试 + 明确报错
import base64, sys

def _b(parts):
    return base64.b64decode(''.join(parts)).decode('utf-8')

PAIRS = {}
PAIRS['index.html'] = [
    ([
        'ICBhc3luYyBmdW5jdGlvbiBjYWxsQUkocmF3LCBzeXNQcm9tcHQsIG1heFRva2Vu',
        'cykgewo=',
    ], [
        'ICBhc3luYyBmdW5jdGlvbiBjYWxsQUkocmF3LCBzeXNQcm9tcHQsIG1heFRva2Vu',
        'cywgb3B0cykgewogICAgY29uc3QgbyA9IG9wdHMgfHwge307Cg==',
    ]),
    ([
        'ICAgIGNvbnN0IGJvZHkgPSB7CiAgICAgIG1vZGVsLAogICAgICB0ZW1wZXJhdHVy',
        'ZTogMC4zLAogICAgICBtZXNzYWdlczogW3sgcm9sZTogJ3N5c3RlbScsIGNvbnRl',
        'bnQ6IHN5c1Byb21wdCB8fCBTWVNfUFJPTVBUIH0sIHsgcm9sZTogJ3VzZXInLCBj',
        'b250ZW50OiBidWlsZFByb21wdChyYXcpIH1dCiAgICB9OwogICAgaWYgKG1heFRv',
        'a2VucykgYm9keS5tYXhfdG9rZW5zID0gbWF4VG9rZW5zOwogICAgY29uc3QgcmVz',
        'ID0gYXdhaXQgZmV0Y2goY2ZnLmJhc2UucmVwbGFjZSgvXC8kLywgJycpICsgJy9j',
        'aGF0L2NvbXBsZXRpb25zJywgewogICAgICBtZXRob2Q6ICdQT1NUJywKICAgICAg',
        'aGVhZGVyczogeyAnQ29udGVudC1UeXBlJzogJ2FwcGxpY2F0aW9uL2pzb24nLCBB',
        'dXRob3JpemF0aW9uOiAnQmVhcmVyICcgKyBjZmcua2V5IH0sCiAgICAgIGJvZHk6',
        'IEpTT04uc3RyaW5naWZ5KGJvZHkpCiAgICB9KTsKICAgIGlmICghcmVzLm9rKSB0',
        'aHJvdyBuZXcgRXJyb3IoYOaOpeWPoyAke3Jlcy5zdGF0dXN977yaJHsoYXdhaXQg',
        'cmVzLnRleHQoKSkuc2xpY2UoMCwgMjAwKX1gKTsKICAgIGNvbnN0IGogPSBhd2Fp',
        'dCByZXMuanNvbigpOwogICAgY29uc3QgdGV4dCA9ICgoKGouY2hvaWNlcyB8fCBb',
        'XSlbMF0gfHwge30pLm1lc3NhZ2UgfHwge30pLmNvbnRlbnQgfHwgJyc7CiAgICBj',
        'b25zdCBzID0gdGV4dC5pbmRleE9mKCd7JyksIGUgPSB0ZXh0Lmxhc3RJbmRleE9m',
        'KCd9Jyk7CiAgICBpZiAocyA9PT0gLTEgfHwgZSA9PT0gLTEpIHRocm93IG5ldyBF',
        'cnJvcign6L+U5Zue5LiN5pivIEpTT04nKTsKICAgIHJldHVybiBKU09OLnBhcnNl',
        'KHRleHQuc2xpY2UocywgZSArIDEpKTsK',
    ], [
        'ICAgIGNvbnN0IGNhblRoaW5rID0gL2RlZXBzZWVrL2kudGVzdChtb2RlbCB8fCAn',
        'JykgfHwgL2RlZXBzZWVrL2kudGVzdChjZmcuYmFzZSB8fCAnJyk7CiAgICBjb25z',
        'dCB1cmwgPSBjZmcuYmFzZS5yZXBsYWNlKC9cLyQvLCAnJykgKyAnL2NoYXQvY29t',
        'cGxldGlvbnMnOwogICAgY29uc3QgbWVzc2FnZXMgPSBbeyByb2xlOiAnc3lzdGVt',
        'JywgY29udGVudDogc3lzUHJvbXB0IHx8IFNZU19QUk9NUFQgfSwgeyByb2xlOiAn',
        'dXNlcicsIGNvbnRlbnQ6IGJ1aWxkUHJvbXB0KHJhdykgfV07CgogICAgYXN5bmMg',
        'ZnVuY3Rpb24gcmVxdWVzdChqc29uTW9kZSwgdGhpbmtpbmcpIHsKICAgICAgY29u',
        'c3QgYm9keSA9IHsgbW9kZWwsIHRlbXBlcmF0dXJlOiAwLjMsIG1lc3NhZ2VzIH07',
        'CiAgICAgIGlmIChtYXhUb2tlbnMpIGJvZHkubWF4X3Rva2VucyA9IG1heFRva2Vu',
        'czsKICAgICAgaWYgKGpzb25Nb2RlKSBib2R5LnJlc3BvbnNlX2Zvcm1hdCA9IHsg',
        'dHlwZTogJ2pzb25fb2JqZWN0JyB9OwogICAgICBpZiAodGhpbmtpbmcgJiYgY2Fu',
        'VGhpbmspIGJvZHkudGhpbmtpbmcgPSB7IHR5cGU6IHRoaW5raW5nIH07CiAgICAg',
        'IGNvbnN0IHJlcyA9IGF3YWl0IGZldGNoKHVybCwgewogICAgICAgIG1ldGhvZDog',
        'J1BPU1QnLAogICAgICAgIGhlYWRlcnM6IHsgJ0NvbnRlbnQtVHlwZSc6ICdhcHBs',
        'aWNhdGlvbi9qc29uJywgQXV0aG9yaXphdGlvbjogJ0JlYXJlciAnICsgY2ZnLmtl',
        'eSB9LAogICAgICAgIGJvZHk6IEpTT04uc3RyaW5naWZ5KGJvZHkpCiAgICAgIH0p',
        'OwogICAgICBpZiAoIXJlcy5vaykgewogICAgICAgIGNvbnN0IGVyciA9IG5ldyBF',
        'cnJvcihg5o6l5Y+jICR7cmVzLnN0YXR1c33vvJokeyhhd2FpdCByZXMudGV4dCgp',
        'KS5zbGljZSgwLCAyMDApfWApOwogICAgICAgIGVyci5odHRwID0gcmVzLnN0YXR1',
        'czsKICAgICAgICB0aHJvdyBlcnI7CiAgICAgIH0KICAgICAgY29uc3QgaiA9IGF3',
        'YWl0IHJlcy5qc29uKCk7CiAgICAgIGNvbnN0IGNoID0gKGouY2hvaWNlcyB8fCBb',
        'XSlbMF0gfHwge307CiAgICAgIGNvbnN0IG1zZyA9IGNoLm1lc3NhZ2UgfHwge307',
        'CiAgICAgIGxldCB0ZXh0ID0gJyc7CiAgICAgIGlmICh0eXBlb2YgbXNnLmNvbnRl',
        'bnQgPT09ICdzdHJpbmcnKSB0ZXh0ID0gbXNnLmNvbnRlbnQ7CiAgICAgIGVsc2Ug',
        'aWYgKEFycmF5LmlzQXJyYXkobXNnLmNvbnRlbnQpKSB0ZXh0ID0gbXNnLmNvbnRl',
        'bnQubWFwKChwKSA9PiAodHlwZW9mIHAgPT09ICdzdHJpbmcnID8gcCA6IChwICYm',
        'IHAudGV4dCkgfHwgJycpKS5qb2luKCcnKTsKICAgICAgY29uc3QgcyA9IHRleHQu',
        'aW5kZXhPZigneycpLCBlID0gdGV4dC5sYXN0SW5kZXhPZignfScpOwogICAgICBp',
        'ZiAocyA9PT0gLTEgfHwgZSA9PT0gLTEgfHwgZSA8IHMpIHsKICAgICAgICBjb25z',
        'dCB3aHkgPSBjaC5maW5pc2hfcmVhc29uID09PSAnbGVuZ3RoJyA/ICdBSSDmgJ3o',
        'gIPlpKrplb/ooqvmiKrmlq3kuoYnCiAgICAgICAgICA6IGNoLmZpbmlzaF9yZWFz',
        'b24gPT09ICdjb250ZW50X2ZpbHRlcicgPyAnQUkg5Zue5aSN6KKr5a6J5YWo6L+H',
        '5ruk5LqGJwogICAgICAgICAgOiAoIXRleHQgJiYgbXNnLnJlYXNvbmluZ19jb250',
        'ZW50KSA/ICdBSSDov5nmrKHlj6rmgJ3ogIPmsqHnu5nlh7rnrZTmoYgnCiAgICAg',
        'ICAgICA6ICdBSSDov5nmrKHmsqHmjIkgSlNPTiDmoLzlvI/lm57nrZQnOwogICAg',
        'ICAgIGNvbnN0IGVyciA9IG5ldyBFcnJvcih3aHkgKyAn77yM6K+35YaN54K55LiA',
        '5qyhJyk7CiAgICAgICAgZXJyLm5vSnNvbiA9IHRydWU7CiAgICAgICAgdGhyb3cg',
        'ZXJyOwogICAgICB9CiAgICAgIHRyeSB7IHJldHVybiBKU09OLnBhcnNlKHRleHQu',
        'c2xpY2UocywgZSArIDEpKTsgfQogICAgICBjYXRjaCAocGFyc2VFcnIpIHsKICAg',
        'ICAgICBjb25zdCBlcnIgPSBuZXcgRXJyb3IoJ0FJIOi/lOWbnueahCBKU09OIOay',
        'oeWGmeWujO+8jOivt+WGjeeCueS4gOasoScpOwogICAgICAgIGVyci5ub0pzb24g',
        'PSB0cnVlOwogICAgICAgIHRocm93IGVycjsKICAgICAgfQogICAgfQoKICAgIC8v',
        'IOesrOS4gOmBje+8muW4piBKU09OIOaooeW8j++8m+aAneiAg+aooeW8j+S/neaM',
        'gem7mOiupO+8iEFJIOWIpOi/meexu+Wwj+ivt+axgueUseiwg+eUqOaWueaMh+Wu',
        'muWFs+mXreaAneiAg++8iQogICAgdHJ5IHsKICAgICAgcmV0dXJuIGF3YWl0IHJl',
        'cXVlc3QodHJ1ZSwgby50aGlua2luZyk7CiAgICB9IGNhdGNoIChlKSB7CiAgICAg',
        'IC8vIOaOpeWPo+ehrOmUmeivr++8iEtleSDml6DmlYjjgIHkvZnpop3kuI3otrPj',
        'gIHpmZDmtYHjgIHmlq3nvZHnrYnvvInnm7TmjqXmiqXvvIzkuI3ph43or5UKICAg',
        'ICAgaWYgKCFlLm5vSnNvbiAmJiBlLmh0dHAgIT09IDQwMCkgdGhyb3cgZTsKICAg',
        'ICAgaWYgKGUuaHR0cCA9PT0gNDAwICYmICEvcmVzcG9uc2VfZm9ybWF0fGpzb25f',
        'b2JqZWN0L2kudGVzdChlLm1lc3NhZ2UpKSB0aHJvdyBlOwogICAgICAvLyDmsqHm',
        'i7/liLAgSlNPTu+8iOaAneiAg+aKiuWGheWuueWQg+WFiSAvIOiiq+aIquaWrSAv',
        'IOiiq+i/h+a7pCAvIOaOpeWPo+S4jeiupCBKU09OIOaooeW8j++8ieKGkiDlhbPm',
        'jonmgJ3ogIPmqKHlvI/lho3opoHkuIDpgY0KICAgIH0KICAgIHJldHVybiBhd2Fp',
        'dCByZXF1ZXN0KGZhbHNlLCAnZGlzYWJsZWQnKTsK',
    ]),
    ([
        'ICAgICAgY29uc3Qgb3V0ID0gYXdhaXQgY2FsbEFJKHJhdywgQ0hBSU5fUFJPTVBU',
        'LCA1MDApOwo=',
    ], [
        'ICAgICAgY29uc3Qgb3V0ID0gYXdhaXQgY2FsbEFJKHJhdywgQ0hBSU5fUFJPTVBU',
        'LCA1MDAsIHsgdGhpbmtpbmc6ICdkaXNhYmxlZCcgfSk7Cg==',
    ]),
]
PAIRS['sw.js'] = [
    ([
        'Lyog6ZSZ6aKY5pysIFNlcnZpY2UgV29ya2VyIMK3IGN1b3RpLTIwMjYtMTItMjAt',
        'aGFuZGxlLXN0eWxlICovCmNvbnN0IENBQ0hFID0gJ2N1b3RpLTIwMjYtMTItMjAt',
        'aGFuZGxlLXN0eWxlJzsK',
    ], [
        'Lyog6ZSZ6aKY5pysIFNlcnZpY2UgV29ya2VyIMK3IGN1b3RpLTIwMjYtMTItMjAt',
        'YWktcmV0cnkgKi8KY29uc3QgQ0FDSEUgPSAnY3VvdGktMjAyNi0xMi0yMC1haS1y',
        'ZXRyeSc7Cg==',
    ]),
]

def main():
    for path, items in PAIRS.items():
        with open(path, 'r', encoding='utf-8', newline='') as f:
            s = f.read()
        for ob, nb in items:
            old = _b(ob)
            new = _b(nb)
            cnt = s.count(old)
            if cnt != 1:
                sys.exit('anchor not unique in %s: %d' % (path, cnt))
            s = s.replace(old, new, 1)
        with open(path, 'w', encoding='utf-8', newline='') as f:
            f.write(s)
        print('patched', path)
    html = open('index.html', encoding='utf-8').read()
    assert 'AI 这次只思考没给出答案' in html
    assert "throw new Error('返回不是 JSON')" not in html
    assert "callAI(raw, CHAIN_PROMPT, 500, { thinking: 'disabled' })" in html
    assert "body.response_format = { type: 'json_object' }" in html
    sw = open('sw.js', encoding='utf-8').read()
    assert 'cuoti-2026-12-20-ai-retry' in sw and 'cuoti-2026-12-20-handle-style' not in sw
    print('verify ok')

if __name__ == '__main__':
    main()
