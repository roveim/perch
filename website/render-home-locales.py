"""Generate locale variants in the disposable Cloudflare publish directory."""
import argparse,hashlib,json,re
from html import escape
from pathlib import Path

def once(document, pattern, value, options=0):
    replaced,n=re.subn(pattern,value,document,flags=options)
    if n!=1: raise ValueError(f"Expected one match, found {n}: {pattern}")
    return replaced

def localize(source, t):
    def e(k): return escape(t[k], quote=True)
    source=once(source,'(<html lang=")[^"]+',lambda m:m[1]+e('tag'))
    source=once(source,r'<title>.*?</title>',lambda _:'<title>Perch · '+e('title')+'</title>',re.S)
    source=once(source,r'(<meta name="description" content=")[^"]*',lambda m:m[1]+e('desc'))
    source=once(source,r'(<h1>).*?(</h1>)',lambda m:m[1]+e('title')+m[2],re.S)
    source=once(source,r'(<p>)[^<]*(</p>)',lambda m:m[1]+e('desc')+m[2])
    source=once(source,r'(</b>\s*)[^<]*(\s+<span>→)',lambda m:m[1]+e('notes')+m[2])
    source=once(source,r'(</svg>\s*)Add to Chrome(\s*<span>↗)',lambda m:m[1]+e('add')+m[2])
    for ident,key in [('flat','grid'),('group','groups'),('popup','activity')]:
        source=once(source,rf'(data-id="{ident}"[^>]*>)[^<]*',lambda m:m[1]+e(key))
        source=once(source,rf'(<img id="{ident}"[^>]+alt=")[^"]+',lambda m:m[1]+'Perch · '+e(key))
    source=once(source,r'(role="group" aria-label=")[^"]*',lambda m:m[1]+e('layout'))
    for anchor,key in [('Privacy','privacy'),('Feedback','feedback'),('Release notes','notes'),('Manual install','install')]:
        source=once(source,rf'(>){anchor}(</a>)',lambda m:m[1]+e(key)+m[2])
    if t['tag']=='zh-TW':
        source=source.replace('changelog-en.html','changelog.html').replace('privacy-en.html','privacy.html').replace('href="/install-en"','href="/install-zh"')
    return source

def equip(document,index, mode):
    nav='<a data-home-language="'+mode+'" href="/en" hidden></a>'
    document=once(document,r'(<header\b.*?</header>)',lambda m:once(m[1],r'<a href="/(?:en|zh)" lang="[^"]+">[^<]*</a>',nav),re.S)
    packed=json.dumps(index,ensure_ascii=False,separators=(',',':')).replace('<','\\u003c')
    asset='<script type="application/json" id="home-language-index">'+packed+'</script><script src="/home-language.js"></script>'
    document=once(document,r'</head>','<link rel="stylesheet" href="/home-language.css"></head>')
    return once(document,r'<script src="\./site\.js\?v=\d+"></script>',asset+'<script src="./site.js?v=12"></script>')

def integrate_js(source):
    source,first= re.subn(r'\A.*?(?=const buttons=)', 'const redirectingLanguage = window.perchHomeLanguageRedirect === true;\n\n',source,1,flags=re.S)
    if first!=1: raise ValueError('Missing expected site.js locale block')
    source=once(source,r"const language=document.querySelector\('header a\[lang\]'\);.*?(?=const demo=)", "const language=document.querySelector('[data-home-language]');\n",re.S)
    source=once(source,r'  language.hash=location.hash[^\n]*\n[^\n]*;',lambda m:m[0].replace('  language.hash','  if (language && !language.hidden) language.hash'))
    # Presence on the homepage only. Leave GA property, consent, exclusions, referrer and query policy intact.
    source=once(source,r"\|\| !/[^\n]+?\.test\(location.pathname\)", "|| !document.querySelector('[data-home-language]')")
    return source

ORIGIN = "https://perch.rove.im"

def home_stem(code, row):
    return "zh" if code == "zh_CN" else row["tag"].lower()

def prepare_search(output, locales):
    # The English root and the localized product landing pages are indexable.
    # Keep /en working, but consolidate the duplicate English URL into /.
    paths = {
        row["tag"]: "/" if code == "en" else "/" + home_stem(code, row)
        for code, row in locales.items()
    }
    homes = {"index.html": "/"} | {
        home_stem(code, row) + ".html": paths[row["tag"]]
        for code, row in locales.items()
    }
    locale_links = "".join(
        f'<link rel="alternate" hreflang="{escape(tag, quote=True)}" href="{ORIGIN}{path}">'
        for tag, path in paths.items()
    ) + f'<link rel="alternate" hreflang="x-default" href="{ORIGIN}/">'
    for path in output.glob("*.html"):
        # Keep the original Google Search Console verification response unchanged.
        if path.name == "google39e5e8235ff1f457.html":
            continue
        if path.name in homes:
            tags = f'<link rel="canonical" href="{ORIGIN}{homes[path.name]}">' + locale_links
        else:
            tags = '<meta name="robots" content="noindex, follow">'
        document = path.read_text(encoding="utf-8")
        path.write_text(once(document, "</head>", lambda _: tags + "</head>", re.I), encoding="utf-8")

    urls = "".join(f"  <url><loc>{ORIGIN}{path}</loc></url>\n" for path in paths.values())
    (output / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        + urls + "</urlset>\n", encoding="utf-8"
    )
    # Crawlers must be allowed to fetch the support pages to see their noindex.
    (output / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\nSitemap: {ORIGIN}/sitemap.xml\n", encoding="utf-8"
    )

def main():
    p=argparse.ArgumentParser()
    p.add_argument('source',type=Path)
    p.add_argument('output',type=Path)
    a=p.parse_args()
    if a.source.resolve()==a.output.resolve(): raise SystemExit('Use disposable staging, not the source directory.')
    a.output.mkdir(parents=True,exist_ok=True)
    data=json.loads(Path(__file__).with_name('home-locales.json').read_text())
    assert len(data)==27 and len({v['tag'] for v in data.values()})==27
    index=[{k:row[k] for k in ('tag','name')} for row in data.values()]
    en, zh, index_page=[(a.source/f'{page}.html').read_text() for page in ('en','zh','index')]
    for code,row in data.items():
        stem=home_stem(code,row)
        page=en if code=='en' else zh if code=='zh_CN' else localize(en,row)
        (a.output/f'{stem}.html').write_text(equip(page,index,'direct'))
    (a.output/'index.html').write_text(equip(index_page,index,'auto'))
    # Cloudflare or a client can retain old bytes under a stable filename even after a query bump.
    # Give each emitted homepage asset a name tied to its bytes; old help pages keep site.css.
    asset_data = {
        'site.css': (a.source/'site.css').read_bytes(),
        'site.js': integrate_js((a.source/'site.js').read_text()).encode('utf-8'),
        'home-language.js': Path(__file__).with_name('home-language.js').read_bytes(),
        'home-language.css': Path(__file__).with_name('home-language.css').read_bytes(),
    }
    for name, content in asset_data.items():
        stem, extension = name.rsplit('.',1)
        stamped = stem + '.' + hashlib.sha256(content).hexdigest()[:16] + '.' + extension
        (a.output/name).write_bytes(content)
        (a.output/stamped).write_bytes(content)
        # Only rewrite generated homepage documents, not the existing support pages.
        for path in [a.output/'index.html', *(a.output/(('zh' if code=='zh_CN' else row['tag'].lower())+'.html') for code,row in data.items())]:
            prepared = once(path.read_text(),r'((?:href|src)=")(?:\./|/)'+re.escape(name)+r'(?:\?v=\d+)?(")',
                            lambda m:m[1]+'/'+stamped+m[2])
            path.write_text(prepared)

    prepare_search(a.output, data)

if __name__=='__main__': main()
