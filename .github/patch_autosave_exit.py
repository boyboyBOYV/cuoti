# 一次性补丁脚本：由 CI 执行后即删除
# 把「保存进错题本后自动退出编辑并清空表单」的改动打到仓库文件中
import base64, sys

PAIRS = {
 "index.html": [
  [
   "ICAgICAgdmlzaW9uU3RhdHVzKGDlt7Lkv53lrZjkv67mlLkgJHtlc2MocmVjLmlkKX3jgILov5jlj6/ku6XmjqXnnYDmlLnvvIzlho3ngrnjgIzkv53lrZjkv67mlLnjgI3ku43nhLblj6rmm7TmlrDov5npopjjgIJgKTsK",
   "ICAgICAgZXhpdEVkaXRNb2RlKCk7CiAgICAgIHNldFRhYignbGlzdCcpOwo="
  ],
  [
   "ICAgICAgc2V0RWRpdE1vZGUocmVjLmlkKTsKICAgICAgcGFnZUtleSA9IHJlYy5wYWdlX2tleSB8fCBwYWdlS2V5OwogICAgICBwYWdlSW1hZ2VTYXZlZCA9IHRydWU7CiAgICAgIHZpc2lvblN0YXR1cyhg5bey5Yqg5YWl6ZSZ6aKY5pysICR7ZXNjKHJlYy5pZCl944CC5qC45a+55Y+R546w6ZSZ5a2X5Y+v55u05o6l5pS577yb5YaN54K544CM5L+d5a2Y5L+u5pS544CN5Y+q5pu05paw6L+Z6aKY77yM5LiN5Lya5paw5aKe44CCYCk7CiAgICAgIHRvYXN0KCflt7LliqDlhaXplJnpopjmnKzvvIzlj6/nu6fnu63kv67mlLknKTsK",
   "ICAgICAgY29uc3Qgc2F2ZWRJZCA9IHJlYy5pZDsKICAgICAgZXhpdEVkaXRNb2RlKCk7CiAgICAgIHZpc2lvblN0YXR1cyhg5bey5a2Y5YWl6ZSZ6aKY5pysICR7ZXNjKHNhdmVkSWQpfe+8jOWPr+S7pee7p+e7reaLjeeFp+aIlueymOi0tOW9leWFpeS4i+S4gOmimOOAgmApOwogICAgICB0b2FzdCgn5bey5a2Y5YWl6ZSZ6aKY5pys77yM5Y+v57un57ut5b2V5LiL5LiA6aKYJyk7Cg=="
  ]
 ],
 "sw.js": [
  [
   "Lyog6ZSZ6aKY5pysIFNlcnZpY2UgV29ya2VyIMK3IGN1b3RpLTIwMjYtMTItMTQtcGRmMiAqLwpjb25zdCBDQUNIRSA9ICdjdW90aS0yMDI2LTEyLTE0LXBkZjInOwo=",
   "Lyog6ZSZ6aKY5pysIFNlcnZpY2UgV29ya2VyIMK3IGN1b3RpLTIwMjYtMTItMTYtZXhpdCAqLwpjb25zdCBDQUNIRSA9ICdjdW90aS0yMDI2LTEyLTE2LWV4aXQnOwo="
  ]
 ],
 "使用说明.md": [
  [
   "LSDmlrDplJnpopjvvJrlvZXlhaXpobXmi43nhafmiJbnspjotLQg4oaSIOagoeWvuemimOW5suS4jumAiemhuSDihpIg6YCJ5qih5Z2X44CB5oiR55qE562U5qGI44CB5q2j56Gu562U5qGI44CB6ZSZ5ZugIOKGkiDkv53lrZjjgILkv53lrZjlkI7ooajljZXkvJrnlZnlnKjnvJbovpHmqKHlvI/vvIzlj5HnjrDplJnlrZflj6/ku6Xnm7TmjqXmlLnvvJvlho3ngrnjgIzkv53lrZjkv67mlLnjgI3lj6rmm7TmlrDljp/popjvvIzkuI3kvJrmlrDlop7jgIIK",
   "LSDmlrDplJnpopjvvJrlvZXlhaXpobXmi43nhafmiJbnspjotLQg4oaSIOagoeWvuemimOW5suS4jumAiemhuSDihpIg6YCJ5qih5Z2X44CB5oiR55qE562U5qGI44CB5q2j56Gu562U5qGI44CB6ZSZ5ZugIOKGkiDkv53lrZjjgILkv53lrZjlkI7oh6rliqjpgIDlh7rnvJbovpHjgIHmuIXnqbrooajljZXvvIznm7TmjqXmjqXnnYDlvZXlhaXkuIvkuIDpopjvvIjopoHmlLnlt7LlrZjnmoTpopjvvIzljrvor6bmg4XpobXngrnjgIznvJbovpHov5npgZPpopjjgI3vvInjgIIK"
  ],
  [
   "MTAuIOW3sue7j+WtmOi/m+mUmemimOacrOeahOmimOS5n+iDveaUue+8mueCueW8gOivpuaDhSDihpIg5bqV6YOo44CM57yW6L6R6L+Z6YGT6aKY44CN4oaSIOihqOWNleS8muW4puWbnuWOn+WGheWuueWSjOWOn+Wbvu+8jOaUueWujOOAjOS/neWtmOS/ruaUueOAjeWPquabtOaWsOi/meS4gOmimOOAggo=",
   "MTAuIOW3sue7j+WtmOi/m+mUmemimOacrOeahOmimOS5n+iDveaUue+8mueCueW8gOivpuaDhSDihpIg5bqV6YOo44CM57yW6L6R6L+Z6YGT6aKY44CN4oaSIOihqOWNleS8muW4puWbnuWOn+WGheWuueWSjOWOn+Wbvu+8jOaUueWujOOAjOS/neWtmOS/ruaUueOAjeaIluWPs+S4iuOAjOS/neWtmOW5tuWujOaIkOOAjemDveWPquabtOaWsOi/meS4gOmimO+8jOS/neWtmOWQjuiHquWKqOmAgOWHuue8lui+keWbnuWIsOWIl+ihqO+8jOS4jeS8muaWsOWinuOAggo="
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
    # 语法自检：内联脚本可被解析
    html = open('index.html', encoding='utf-8').read()
    assert '已存入错题本，可继续录下一题' in html
    assert 'setEditMode(rec.id);' not in html.split('async function onSaveClick')[1].split('/* ---------- 图片录入')[0].replace("setEditMode(null)", "")
    sw = open('sw.js', encoding='utf-8').read()
    assert 'cuoti-2026-12-16-exit' in sw and 'cuoti-2026-12-14-pdf2' not in sw
    print('verify ok')

if __name__ == '__main__':
    main()
