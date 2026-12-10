"""Extract bounded evidence from publisher-supplied RSS, without fetching articles."""
import re
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

class Snippet(HTMLParser):
    def __init__(self):
        super().__init__()
        self.text = []
        self.images = []

    def handle_data(self, value):
        self.text.append(value)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'img' and attrs.get('src') and attrs.get('alt'):
            self.images.append((attrs['src'], attrs['alt']))


def from_entry(fields, url):
    summary = Snippet()
    field = fields.get('description')
    if field is None:
        field = fields.get('summary')
    if field is not None:
        summary.feed(''.join(field.itertext())[:2000])
    text = re.sub(r'\s+', ' ', ' '.join(summary.text)).strip()
    # Keep complete sentences only. A teaser ending in an ellipsis is not evidence.
    facts = []
    for match in re.finditer(r'.+?[.!?](?=\s|$)', text):
        sentence = match.group().strip()
        if 35 <= len(sentence) <= 300 and not sentence.endswith('...') and len(facts) < 2:
            facts.append({'text': sentence, 'locator': '官方 RSS 摘要 · ' + sentence[:45]})
    media = Snippet()
    body = fields.get('encoded')
    if body is not None:
        media.feed(''.join(body.itertext())[:24000])
    assets = []
    for raw, label in media.images[:4]:
        target = urljoin(url, raw)
        if urlsplit(target).scheme != 'https':
            continue
        label = re.sub(r'\s+', ' ', label).strip()[:180]
        if not label:
            continue
        kind = ('render' if re.search(r'render|artist.s (impression|concept)', label, re.I)
                else 'illustration' if re.search(r'illustration|diagram', label, re.I)
                else 'photo' if re.search(r'photograph|photo of', label, re.I)
                else 'unclassified')
        assets.append({'url': target, 'label': label, 'kind': kind, 'rights': 'needs_review'})
    return {'facts': facts, 'assets': assets}
