# 一次性补丁脚本：由 CI 执行后即删除
# AI 讲解/AI 判：带上用户填的正确答案并要求以此为准，回填时不允许覆盖用户答案
import base64, sys

def _b(parts):
    return base64.b64decode(''.join(parts)).decode('utf-8')

PAIRS = {}
PAIRS['index.html'] = [
    ([
        '5Y+q6L6T5Ye65LiA5LiqIEpTT04g5a+56LGh77yM5LiN6KaB6Kej6YeK44CB5LiN',
        '6KaB5Luj56CB5Z2X5Zu05qCP44CC5a2X5q6177yaCg==',
    ], [
        '562U5qGI5Lul55So5oi357uZ55qE44CQ5q2j56Gu562U5qGI77yI5Lul5q2k5Li6',
        '5YeG77yM5LiN6KaB5pS5562U5qGI77yJ44CR5Li65YeG77ya55So5oi35raI5oGv',
        '6YeM5Y+q6KaB5pyJ6L+Z5LiA6aG577yMY29ycmVjdF9hbnN3ZXIg5a2X5q615bCx',
        '5b+F6aG75Y6f5qC36L+U5Zue5a6D77yM5LiN5b6X6Ieq6KGM5pS55oiQ5Yir55qE',
        '6YCJ6aG577yb6K6y6Kej6KaB5oyJ6L+Z5Liq562U5qGI5bGV5byA77yM6K6y5riF',
        '5Li65LuA5LmI6YCJ5a6D44CB5YW25LuW6YCJ6aG56ZSZ5Zyo5ZOq44CC5aaC5p6c',
        '5L2g5o6o5ryU5Ye655qE57uT6K6655ZKM5a6D5LiN5ZCM77yM5Lmf5LiN6K645pS5',
        '562U5qGI77yM5Y+q5Zyo56ysIDQg5q6144CM5oiR55qE562U5qGI5aSE55CG44CN',
        '6YeM5Yqg5LiA5Y+l44CM5oyJ57uZ5a6a562U5qGIIFgg6K6y6Kej77yb5oyJ6aKY',
        '5bmy5o6o5ryU5oiR566X5Yiw55qE5pivIFnjgI3jgIIKCuWPqui+k+WHuuS4gOS4',
        'qiBKU09OIOWvueixoe+8jOS4jeimgeino+mHiuOAgeS4jeimgeS7o+eggeWdl+Wb',
        'tOagj+OAguWtl+aute+8mgo=',
    ]),
    ([
        'ICAgIGlmIChyYXcub3B0aW9ucykgeyBsaW5lcy5wdXNoKCfjgJDpgInpobnjgJEn',
        'KTsgQUJDRC5mb3JFYWNoKChrKSA9PiB7IGlmIChyYXcub3B0aW9uc1trXSkgbGlu',
        'ZXMucHVzaChgJHtrfS4gJHtyYXcub3B0aW9uc1trXX1gKTsgfSk7IH0K',
    ], [
        'ICAgIGlmIChyYXcub3B0aW9ucykgeyBsaW5lcy5wdXNoKCfjgJDpgInpobnjgJEn',
        'KTsgQUJDRC5mb3JFYWNoKChrKSA9PiB7IGlmIChyYXcub3B0aW9uc1trXSkgbGlu',
        'ZXMucHVzaChgJHtrfS4gJHtyYXcub3B0aW9uc1trXX1gKTsgfSk7IH0KICAgIGlm',
        'IChyYXcuY29ycmVjdF9hbnN3ZXIpIGxpbmVzLnB1c2goYOOAkOato+ehruetlOah',
        'iO+8iOS7peatpOS4uuWHhu+8jOS4jeimgeaUueetlOahiO+8ieOAkSR7cmF3LmNv',
        'cnJlY3RfYW5zd2VyfWApOwo=',
    ]),
    ([
        'ICAgICAgZmlsbEZvcm0oT2JqZWN0LmFzc2lnbih7fSwgcmF3LCBvdXQpKTsKICAg',
        'ICAgdG9hc3QoJ+W3suWhq+WFpe+8jOagoeWvueWQjuS/neWtmCcpOwo=',
    ], [
        'ICAgICAgY29uc3QgbWVyZ2VkID0gT2JqZWN0LmFzc2lnbih7fSwgcmF3LCBvdXQp',
        'OwogICAgICAvLyDnlKjmiLfoh6rlt7HloavnmoTmraPnoa7nrZTmoYggLyDmiJHn',
        'moTnrZTmoYjmnIDmnYPlqIHvvJpBSSDlj6rog73nhafnnYDliIbmnpDvvIzkuI3o',
        'rrjopobnm5YKICAgICAgaWYgKHJhdy5jb3JyZWN0X2Fuc3dlcikgbWVyZ2VkLmNv',
        'cnJlY3RfYW5zd2VyID0gcmF3LmNvcnJlY3RfYW5zd2VyOwogICAgICBpZiAocmF3',
        'LnVzZXJfYW5zd2VyKSBtZXJnZWQudXNlcl9hbnN3ZXIgPSByYXcudXNlcl9hbnN3',
        'ZXI7CiAgICAgIGZpbGxGb3JtKG1lcmdlZCk7CiAgICAgIGNvbnN0IGNsYXNoID0g',
        'cmF3LmNvcnJlY3RfYW5zd2VyICYmIG91dC5jb3JyZWN0X2Fuc3dlciAmJiBTdHJp',
        'bmcob3V0LmNvcnJlY3RfYW5zd2VyKS50b1VwcGVyQ2FzZSgpICE9PSBTdHJpbmco',
        'cmF3LmNvcnJlY3RfYW5zd2VyKS50b1VwcGVyQ2FzZSgpOwogICAgICB0b2FzdChj',
        'bGFzaCA/IGDlt7LloavlhaXvvJvmraPnoa7nrZTmoYjkv53mjIHkvaDloavnmoQg',
        'JHtyYXcuY29ycmVjdF9hbnN3ZXJ977yIQUkg5Yik55qEICR7b3V0LmNvcnJlY3Rf',
        'YW5zd2VyfSDlt7Llv73nlaXvvIlgIDogJ+W3suWhq+WFpe+8jOagoeWvueWQjuS/',
        'neWtmCcpOwo=',
    ]),
]
PAIRS['sw.js'] = [
    ([
        'Lyog6ZSZ6aKY5pysIFNlcnZpY2UgV29ya2VyIMK3IGN1b3RpLTIwMjYtMTItMjAt',
        'YWktcmV0cnkgKi8KY29uc3QgQ0FDSEUgPSAnY3VvdGktMjAyNi0xMi0yMC1haS1y',
        'ZXRyeSc7Cg==',
    ], [
        'Lyog6ZSZ6aKY5pysIFNlcnZpY2UgV29ya2VyIMK3IGN1b3RpLTIwMjYtMTItMjAt',
        'YW5zd2VyLWZpcnN0ICovCmNvbnN0IENBQ0hFID0gJ2N1b3RpLTIwMjYtMTItMjAt',
        'YW5zd2VyLWZpcnN0JzsK',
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
    assert '答案以用户给的【正确答案（以此为准，不要改答案）】为准' in html
    assert '【正确答案（以此为准，不要改答案）】${raw.correct_answer}' in html
    assert 'if (raw.correct_answer) merged.correct_answer = raw.correct_answer;' in html
    assert 'if (raw.user_answer) merged.user_answer = raw.user_answer;' in html
    assert 'AI 判的 ${out.correct_answer} 已忽略' in html
    sw = open('sw.js', encoding='utf-8').read()
    assert 'cuoti-2026-12-20-answer-first' in sw and 'cuoti-2026-12-20-ai-retry' not in sw
    print('verify ok')

if __name__ == '__main__':
    main()
