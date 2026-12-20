# 一次性补丁脚本：由 CI 执行后即删除
# 修复 AI 讲解/AI 判「返回不是 JSON」：JSON 模式 + 空 content 自动关思考重试 + 明确报错
import base64, sys

PAIRS = {
 "index.html": [
  [
   "ICBhc3luYyBmdW5jdGlvbiBjYWxsQUkocmF3LCBzeXNQcm9tcHQsIG1heFRva2Vucykgewo=",
   "ICBhc3luYyBmdW5jdGlvbiBjYWxsQUkocmF3LCBzeXNQcm9tcHQsIG1heFRva2Vucywgb3B0cykgewogICAgY29uc3QgbyA9IG9wdHMgfHwge307Cg=="
  ],
  [
   "ICAgIGNvbnN0IGJvZHkgPSB7CiAgICAgIG1vZGVsLAogICAgICB0ZW1wZXJhdHVyZTogMC4zLAogICAgICBtZXNzYWdlczogW3sgcm9sZTogJ3N5c3RlbScsIGNvbnRlbnQ6IHN5c1Byb21wdCB8fCBTWVNfUFJPTVBUIH0sIHsgcm9sZTogJ3VzZXInLCBjb250ZW50OiBidWlsZFByb21wdChyYXcpIH1dCiAgICB9OwogICAgaWYgKG1heFRva2VucykgYm9keS5tYXhfdG9rZW5zID0gbWF4VG9rZW5zOwogICAgY29uc3QgcmVzID0gYXdhaXQgZmV0Y2goY2ZnLmJhc2UucmVwbGFjZSgvXFwvJC8sICcnKSArICcvY2hhdC9jb21wbGV0aW9ucycsIHsKICAgICAgbWV0aG9kOiAnUE9TVCcsCiAgICAgIGhlYWRlcnM6IHsgJ0NvbnRlbnQtVHlwZSc6ICdhcHBsaWNhdGlvbi9qc29uJywgQXV0aG9yaXphdGlvbjogJ0JlYXJlciAnICsgY2ZnLmtleSB9LAogICAgICBib2R5OiBKU09OLnN0cmluZ2lmeShib2R5KQogICAgfSk7CiAgICBpZiAoIXJlcy5vaykgdGhyb3cgbmV3IEVycm9yKGDmjonlj6MgJHtyZXMuc3RhdHVzfXTvvJokeyhhd2FpdCByZXMudGV4dCgpKS5zbGljZSgwLCAyMDApfWApOwogICAgY29uc3QgaiA9IGF3YWl0IHJlcy5qc29uKCk7CiAgICBjb25zdCB0ZXh0ID0gKCgoai5jaG9pY2VzIHx8IFtdKVswXSB8fCB7fSkubWVzc2FnZSB8fCB7fSkuY29udGVudCB8fCAnJzsKICAgIGNvbnN0IHMgPSB0ZXh0LmluZGV4T2YoJ3snKSwgZSA9IHRleHQubGFzdEluZGV4T2YoJ30nKTsKICAgIGlmIChzID09PSAtMSB8fCBlID09PSAtMSkgdGhyb3cgbmV3IEVycm9yKCfov5Tlm54g5LiN5pivIEpTT04nKTsKICAgIHJldHVybiBKU09OLnBhcnNlKHRleHQuc2xpY2UocywgZSArIDEpKTsK",
   "ICAgIGNvbnN0IGNhblRoaW5rID0gL2RlZXBzZWVrL2kudGVzdChtb2RlbCB8fCAnJykgfHwgL2RlZXBzZWVrL2kudGVzdChjZmcuYmFzZSB8fCAnJyk7CiAgICBjb25zdCB1cmwgPSBjZmcuYmFzZS5yZXBsYWNlKC9cXC8kLywgJycpICsgJy9jaGF0L2NvbXBsZXRpb25zJzsKICAgIGNvbnN0IG1lc3NhZ2VzID0gW3sgcm9sZTogJ3N5c3RlbScsIGNvbnRlbnQ6IHN5c1Byb21wdCB8fCBTWVNfUFJPTVBUIH0sIHsgcm9sZTogJ3VzZXInLCBjb250ZW50OiBidWlsZFByb21wdChyYXcpIH1dOwoKICAgIGFzeW5jIGZ1bmN0aW9uIHJlcXVlc3QoanNvbk1vZGUsIHRoaW5raW5nKSB7CiAgICAgIGNvbnN0IGJvZHkgPSB7IG1vZGVsLCB0ZW1wZXJhdHVyZTogMC4zLCBtZXNzYWdlcyB9OwogICAgICBpZiAobWF4VG9rZW5zKSBib2R5Lm1heF90b2tlbnMgPSBtYXhUb2tlbnM7CiAgICAgIGlmIChqc29uTW9kZSkgYm9keS5yZXNwb25zZV9mb3JtYXQgPSB7IHR5cGU6ICdqc29uX29iamVjdCcgfTsKICAgICAgaWYgKHRoaW5raW5nICYmIGNhblRoaW5rKSBib2R5LnRoaW5raW5nID0geyB0eXBlOiB0aGlua2luZyB9OwogICAgICBjb25zdCByZXMgPSBhd2FpdCBmZXRjaCh1cmwsIHsKICAgICAgICBtZXRob2Q6ICdQT1NUJywKICAgICAgICBoZWFkZXJzOiB7ICdDb250ZW50LVR5cGUnOiAnYXBwbGljYXRpb24vanNvbicsIEF1dGhvcml6YXRpb246ICdCZWFyZXIgJyArIGNmZy5rZXkgfSwKICAgICAgICBib2R5OiBKU09OLnN0cmluZ2lmeShib2R5KQogICAgICB9KTsKICAgICAgaWYgKCFyZXMub2spIHsKICAgICAgICBjb25zdCBlcnIgPSBuZXcgRXJyb3IoYOaOpeWPo+Wksei0pSAke3Jlcy5zdGF0dXN977yaJHsoYXdhaXQgcmVzLnRleHQoKSkuc2xpY2UoMCwgMjAwKX1gKTsKICAgICAgICBlcnIuaHR0cCA9IHJlcy5zdGF0dXM7CiAgICAgICAgdGhyb3cgZXJyOwogICAgICB9CiAgICAgIGNvbnN0IGogPSBhd2FpdCByZXMuanNvbigpOwogICAgICBjb25zdCBjaCA9IChqLmNob2ljZXMgfHwgW10pWzBdIHx8IHt9OwogICAgICBjb25zdCBtc2cgPSBjaC5tZXNzYWdlIHx8IHt9OwogICAgICBsZXQgdGV4dCA9ICcnOwogICAgICBpZiAodHlwZW9mIG1zZy5jb250ZW50ID09PSAnc3RyaW5nJykgdGV4dCA9IG1zZy5jb250ZW50OwogICAgICBlbHNlIGlmIChBcnJheS5pc0FycmF5KG1zZy5jb250ZW50KSkgdGV4dCA9IG1zZy5jb250ZW50Lm1hcCgocCkgPT4gKHR5cGVvZiBwID09PSAnc3RyaW5nJyA/IGhot (pICYmIHAudGV4dCkgfHwgJycpKS5qb2luKCcnKTsKICAgICAgY29uc3QgcyA9IHRleHQuaW5kZXhPZigneycpLCBlID0gdGV4dC5sYXN0SW5kZXhPZignfScpOwogICAgICBpZiAocyA9PT0gLTEgfHwgZSA9PT0gLTEgfHwgZSA8IHMpIHsKICAgICAgICBjb25zdCB3aHkgPSBjaC5maW5pc2hfcmVhc29uID09PSAnbGVuZ3RoJyA/ICdBSSDmgJ3ogIPlpKrplb/ooqvmiKrmlq3kuoYnCiAgICAgICAgICA6IGNoLmZpbmlzaF9yZWFzb24gPT09ICdjb250ZW50X2ZpbHRlcicgPyAnQUkg5Zue5aSN6KKr5a6J5YWo6L+H5ruk5LqGJwogICAgICAgICAgOiAoIXRleHQgJiYgbXNnLnJlYXNvbmluZ19jb250ZW50KSA/ICdBSSDov5nmrKHlj6rmgJ3ogIPmsqHnu5nlh7rnrZTmoYgnCiAgICAgICAgICA6ICdBSSDov5nmrKHmsqHmjIkgSlNPTiDmoLzlvI/lm57nrZQnOwogICAgICAgIGNvbnN0IGVyciA9IG5ldyBFcnJvcih3aHkgKyAn77yM6K+35YaN54K55LiA5qyhJyk7CiAgICAgICAgZXJyLm5vSnNvbiA9IHRydWU7CiAgICAgICAgdGhyb3cgZXJyOwogICAgICB9CiAgICAgIHRyeSB7IHJldHVybiBKU09OLnBhcnNlKHRleHQuc2xpY2UocywgZSArIDEpKTsgfQogICAgICBjYXRjaCAocGFyc2VFcnIpIHsKICAgICAgICBjb25zdCBlcnIgPSBuZXcgRXJyb3IoJ0FJIOi/lOWbnueahCBKU09OIOayoeWGmeWujO+8jOivt+WGjeeCueS4gOasoScpOwogICAgICAgIGVyci5ub0pzb24gPSB0cnVlOwogICAgICAgIHRocm93IGVycjsKICAgICAgfQogICAgfQoKICAgIC8vIOesrOS4gOmBje+8muW4piBKU09OIOaooeW8j++8m+aAneiAg+aooeW8j+S/neaMgem7mOiupO+8iEFJIOWIpOi/meexu+Wwj+ivt+axgueUseiwg+eUqOaWueaMh+WumuWFs+mXreaAneiAg++8iQogICAgdHJ5IHsKICAgICAgcmV0dXJuIGF3YWl0IHJlcXVlc3QodHJ1ZSwgby50aGlua2luZyk7CiAgICB9IGNhdGNoIChlKSB7CiAgICAgIC8vIOaOpeWPo+ehrOmUmeivr++8iEtleSDml6DmlYjjgIHkvZnpop3kuI3otrPjgIHpmZDmtYHjgIHmlq3nvZHnrYnvvInnm7TmjqXmiqXvvIzkuI3ph43or5UKICAgICAgaWYgKCFlLm5vSnNvbiAmJiBlLmh0dHAgIT09IDQwMCkgdGhyb3cgZTsKICAgICAgaWYgKGUuaHR0cCA9PT0gNDAwICYmICEvcmVzcG9uc2VfZm9ybWF0fGpzb25fb2JqZWN0L2kudGVzdChlLm1lc3NhZ2UpKSB0aHJvdyBlOwogICAgICAvLyDmsqHmi7/liLAgSlNPTu+8iOaAneiAg+aKiuWGheWuueWQg+WFiSAvIOiiq+aIquaWrSAvIOiiq+i/h+a7pCAvIOaOpeWPo+S4jeiupCBKU09OIOaooeW8j++8ieKGkiDlhbPmjonmgJ3ogIPmqKHlvI/lho3opoHkuIDpgY0KICAgIH0KICAgIHJldHVybiBhd2FpdCByZXF1ZXN0KGZhbHNlLCAnZGlzYWJsZWQnKTsK"
  ],
  [
   "ICAgICAgY29uc3Qgb3V0ID0gYXdhaXQgY2FsbEFJKHJhdywgQ0hBSU5fUFJPTVBULCA1MDApOwo=",
   "ICAgICAgY29uc3Qgb3V0ID0gYXdhaXQgY2FsbEFJKHJhdywgQ0hBSU5fUFJPTVBULCA1MDAsIHsgdGhpbmtpbmc6ICdkaXNhYmxlZCcgfSk7Cg=="
  ]
 ],
 "sw.js": [
  [
   "Lyog6ZSZ6aKY5pysIFNlcnZpY2UgV29ya2VyIMK3IGN1b3RpLTIwMjYtMTItMjAtaGFuZGxlLXN0eWxlICovCmNvbnN0IENBQ0hFID0gJ2N1b3RpLTIwMjYtMTItMjAtaGFuZGxlLXN0eWxlJzsK",
   "Lyog6ZSZ6aKY5pysIFNlcnZpY2UgV29ya2VyIMK3IGN1b3RpLTIwMjYtMTItMjAtYWktcmV0cnkgKi8KY29uc3QgQ0FDSEUgPSAnY3VvdGktMjAyNi0xMi0yMC1haS1yZXRyeSc7Cg=="
  ]
 ]
}

def main():
    for path, items in PAIRS.items():
        with open(path, 'r', encoding='utf-8', newline='') as f:
            s = f.read()
        for ob, nb in items:
            old = base64.b64decode(ob).decode('utf-8')
            new = base64.b64decode(nb).decode('utf-8')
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
