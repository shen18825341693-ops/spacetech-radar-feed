"""Bounded RSS/Atom/RDF or HTML headline extraction. No scripts are executed."""
import sys, json, re, html, email.utils
import xml.etree.ElementTree as ET
from evidence import from_entry
from datetime import datetime, timezone
from html.parser import HTMLParser

def clean(s):
    return re.sub(r'\s+', ' ', html.unescape(s or '')).strip()

class Node:
    def __init__(self, tag='', attrs=None, parent=None):
        self.tag, self.attrs, self.parent, self.parts = tag, dict(attrs or []), parent, []
    def text(self):
        return clean(' '.join(p.text() if isinstance(p, Node) else p for p in self.parts))

class Tree(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = self.cur = Node(); self.links = []
    def handle_starttag(self, tag, attrs):
        n = Node(tag, attrs, self.cur); self.cur.parts.append(n)
        if tag == 'a': self.links.append(n)
        if tag not in ('area','base','br','col','embed','hr','img','input','link','meta','param','source','track','wbr'): self.cur = n
    def handle_startendtag(self, tag, attrs):
        self.handle_starttag(tag, attrs)
        if self.cur.tag == tag: self.cur = self.cur.parent or self.root
    def handle_endtag(self, tag):
        n = self.cur
        while n.parent:
            if n.tag == tag: self.cur = n.parent; break
            n = n.parent
    def handle_data(self, data):
        if self.cur.tag not in ('script','style'): self.cur.parts.append(data)

def iso_date(s, day_first=False):
    s = clean(s)
    if not s: return None
    if day_first:
        m = re.fullmatch(r'(\d{1,2})/(\d{1,2})/(20\d{2})', s)
        if m:
            try: return datetime(int(m[3]),int(m[2]),int(m[1])).date().isoformat()
            except ValueError: return None
    try:
        d = email.utils.parsedate_to_datetime(s)
        return d.date().isoformat()
    except (ValueError,TypeError,OverflowError): pass
    m = re.search(r'(20\d{2})[-/年.](\d{1,2})[-/月.](\d{1,2})',s)
    reverse = re.fullmatch(r'(\d{2})[.](\d{2})[.](20\d{2})',s)
    if reverse:
        try: return datetime(*map(int,reversed(reverse.groups()))).date().isoformat()
        except ValueError: return None
    if not m: m = re.search(r'(20\d{2})(\d{2})(\d{2})',s)
    if m:
        try: return datetime(*map(int,m.groups())).date().isoformat()
        except ValueError: return None
    for pattern, formats in [
        (r'\b[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+20\d{2}', ['%B %d %Y','%b %d %Y']),
        (r'\b\d{1,2}\s+[A-Za-z]{3,9},?\s+20\d{2}', ['%d %B %Y','%d %b %Y']),
        (r'\b\d{1,2}\s+\d{1,2}月\s+20\d{2}', ['%d %m月 %Y'])]:
        m = re.search(pattern,s)
        if m:
            for f in formats:
                try: return datetime.strptime(m[0].replace(',','').replace('.',''),f).date().isoformat()
                except ValueError: pass
    return None

def extract(text, kind):
    if kind in ('spacex-sec', 'rocket-lab-sec'):
        issuer, cik = ('SpaceX', '1181412') if kind == 'spacex-sec' else ('Rocket Lab', '1819994')
        data = json.loads(text)
        if str(data.get('cik', '')).lstrip('0') != cik:
            raise ValueError('Unexpected SEC issuer')
        recent = data['filings']['recent']
        result = []
        for form, date, accession, document in zip(
            recent['form'], recent['filingDate'], recent['accessionNumber'], recent['primaryDocument']
        ):
            if form not in ('8-K', '10-Q', '10-K', '6-K') or not iso_date(date):
                continue
            if not re.fullmatch(r'[0-9-]{20}', accession) or not re.fullmatch(r'[a-zA-Z0-9_.-]+[.]htm[l]?', document):
                continue
            result.append({'title': issuer + ' SEC filing ' + form + ' · ' + date,
                           'url': 'https://www.sec.gov/Archives/edgar/data/' + cik + '/' + accession.replace('-', '') + '/' + document,
                           'publishedDate': date})
        return result
    if kind == 'northrop':
        m=re.search(r'<script\b[^>]*id=[\"\']__NEXT_DATA__[\"\'][^>]*>(.*?)</script>',text,re.S)
        if not m: raise ValueError('Missing newsroom public CMS data')
        result=[]
        def walk(n):
            if isinstance(n,dict):
                f=n.get('fields',{})
                title=f.get('Headline',{}).get('value') if isinstance(f,dict) else None
                date=f.get('Published Date',{}).get('value') if isinstance(f,dict) else None
                if title and date and isinstance(n.get('url'),str) and n['url'].startswith('/'):
                    result.append({'title':clean(title),'url':n['url'],'publishedDate':iso_date(date)})
                for v in n.values(): walk(v)
            elif isinstance(n,list):
                for v in n: walk(v)
        walk(json.loads(m[1]))
        return result
    if kind == 'ispace':
        data=json.loads(text)
        if data.get('code') != 200 or not isinstance(data.get('data'),list):
            raise ValueError('Invalid iSpace news response')
        return [{'title':clean(x['title']), 'url':'https://www.i-space.com.cn/news/'+str(x['id']), 'publishedDate':iso_date(x.get('create_time'))} for x in data['data'] if x.get('status')==1 and str(x.get('id','')).isdigit() and x.get('title')]
    if kind == 'spacex':
        from urllib.parse import quote
        data=json.loads(text)
        if not isinstance(data,list): raise ValueError('Expected SpaceX update list')
        return [{'title':clean(x['title']), 'url':'https://www.spacex.com/updates/#'+quote(x['updateId'],safe='-'), 'publishedDate':iso_date(x.get('date'))} for x in data if x.get('title') and x.get('updateId')]
    if kind == 'spacex-missions':
        from urllib.parse import quote
        data=json.loads(text)
        if not isinstance(data,list): raise ValueError('Expected SpaceX mission list')
        return [{'title':clean(x['title']), 'url':'https://www.spacex.com/launches/'+quote(x['link'],safe='-'), 'publishedDate':iso_date(x.get('launchDate')), 'dateKind':'mission', 'missionPhase':'planned' if x.get('missionStatus')=='upcoming' else 'listed'} for x in data if x.get('title') and x.get('link') and x.get('launchDate')]
    if kind == 'feed':
        root = ET.fromstring(text)
        result=[]
        for entry in root.iter():
            if entry.tag.split('}')[-1] not in ('item','entry'): continue
            fields={x.tag.split('}')[-1]:x for x in entry}
            title=fields.get('title'); link=fields.get('link')
            if title is None or link is None: continue
            date=next((fields[k].text for k in ('pubDate','published','date','updated') if k in fields),None)
            url = link.attrib.get('href') or clean(link.text)
            result.append({'title':clean(''.join(title.itertext())), 'url':url, 'publishedDate':iso_date(date), 'evidence':from_entry(fields, url)})
        return result
    tree=Tree();tree.feed(text); result=[]
    for a in tree.links:
        title=a.attrs.get('title') or a.text()
        if not title: continue
        # A heading inside a linked card is preferable to its whole description.
        def headings(n):
            for p in n.parts:
                if isinstance(p,Node):
                    if p.tag in ('h1','h2','h3','h4') or (kind=='orienspace' and p.tag=='p' and 'desc' in p.attrs.get('class','').split()): yield p.text()
                    else: yield from headings(p)
        hs=list(headings(a)); title=hs[0] if hs else title
        if kind == 'cnsa' and not hs and not a.attrs.get('title'):
            # The official listing may put a headline, date and description in one link.
            # Prefer an explicit title node or leading text before a standalone date.
            def explicit_titles(n):
                for part in n.parts:
                    if isinstance(part, Node):
                        if re.search(r'(?:^|[ _-])(?:title|headline)(?:$|[ _-])',part.attrs.get('class',''),re.I):
                            yield part.text()
                        else:
                            yield from explicit_titles(part)
            candidate=next(iter(explicit_titles(a)),None)
            if candidate: title=candidate
            else:
                # Do not infer a publication date from text embedded in a headline.
                for part in a.parts:
                    if isinstance(part,Node) and part.tag == 'time': break
                    if isinstance(part,Node):
                        value=part.text()
                        if value and re.fullmatch(r'20\d{2}[-/]\d{1,2}[-/]\d{1,2}',value): break
                        if value and len(value) <= 120:
                            title=value;break
                    elif clean(part):
                        title=clean(part);break
        def date_nodes(n):
            for child in n.parts:
                if not isinstance(child,Node): continue
                text=child.attrs.get('datetime') or child.text()
                # Only standalone date fields, never dates inside a headline/description.
                if len(text)<45 and (child.tag=='time' or re.fullmatch(r'[\d\s年/月日.,:T+Z-]+',text) or re.fullmatch(r'(?:[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+20\d{2}|\d{1,2}\s+[A-Za-z]{3,9},?\s+20\d{2})',text)):
                    d=iso_date(text, day_first=kind=='orienspace')
                    if d: yield d
                else: yield from date_nodes(child)
        date=None;n=a
        for _ in range(4):
            if not n or n.tag in ('body','html') or len(n.text())>1400: break
            dates=set(date_nodes(n))
            if len(dates)==1: date=next(iter(dates));break
            if len(dates)>1: break
            n=n.parent
        if not date:
            path=a.attrs.get('href','').split('?')[0]
            match=re.search(r'(?:/t|/)(20\d{6})[_/-]|/(20\d{2}/\d{2}/\d{2})/',path)
            if match: date=iso_date(next(g for g in match.groups() if g))
        title=re.sub(r'^(?:\d{1,2}\s+[A-Za-z]{3,9},?\s+20\d{2}|[A-Za-z]{3,9}\s+\d{1,2},?\s+20\d{2})\s+','',clean(title))
        title=re.sub(r'\s+(?:Read more|Full story|View all)$','',title,flags=re.I)
        if kind=='skyroot': date=None  # Listing dates can differ from linked publishers' publication dates.
        result.append({'title':title,'url':a.attrs.get('href',''),'publishedDate':date})
    return result

if __name__=='__main__':
    payload=json.load(sys.stdin)
    print(json.dumps(extract(payload['text'],payload['kind']),ensure_ascii=False))
