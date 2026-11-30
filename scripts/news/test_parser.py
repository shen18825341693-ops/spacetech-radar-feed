import unittest
from importlib.util import spec_from_file_location, module_from_spec
from pathlib import Path
spec=spec_from_file_location('parser',Path(__file__).with_name('parse-source.py'));p=module_from_spec(spec);spec.loader.exec_module(p)
class ParserTests(unittest.TestCase):
 def test_rss_atom_rdf(self):
  for doc in ['<rss><channel><item><title>Flight &amp; orbit</title><link>https://example.com/one</link><pubDate>Wed, 25 Nov 2026 12:00:00 GMT</pubDate></item></channel></rss>','<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Flight &amp; orbit</title><link href="https://example.com/one"/><published>2026-11-25T12:00:00Z</published></entry></feed>','<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/"><item><title>Flight &amp; orbit</title><link>https://example.com/one</link><dc:date>2026-11-25T12:00:00Z</dc:date></item></rdf:RDF>']:
   item=p.extract(doc,'feed')[0];self.assertEqual(item['title'],'Flight & orbit');self.assertEqual(item['publishedDate'],'2026-11-25')
 def test_card_title_and_sibling_publication_date(self):
  item=p.extract('<article><time>Nov 25, 2026</time><a href="/news/one"><h3>New mission announcement</h3><p>Long detail that must not become a headline</p></a></article>','html')[0]
  self.assertEqual(item['title'],'New mission announcement');self.assertEqual(item['publishedDate'],'2026-11-25')
 def test_url_date_and_undated(self):
  self.assertEqual(p.extract('<a href="/202611/t20261125_123.html">Official launch news</a>','html')[0]['publishedDate'],'2026-11-25')
  self.assertIsNone(p.extract('<a href="/news/one">Official launch news</a>','html')[0]['publishedDate'])
 def test_mission_date_in_headline_is_not_publication(self):
  item=p.extract('<article><span class="date">26.10.2026</span><a href="/news/mission-on-december-17-2026">Mission launches December 17, 2026</a></article>','html')[0]
  self.assertEqual(item['publishedDate'],'2026-10-26')
 def test_spacex_mission_dates_do_not_become_publication_or_success_claims(self):
  import json
  data=[dict(title='NG-25 Mission',link='ng25',launchDate='2026-11-29',missionStatus='final'),dict(title='Upcoming mission',link='next',launchDate='2026-12-04',missionStatus='upcoming')]
  result=p.extract(json.dumps(data),'spacex-missions')
  self.assertEqual(result[0]['dateKind'],'mission');self.assertEqual(result[0]['missionPhase'],'listed');self.assertNotIn('success',str(result))
  self.assertEqual(result[1]['missionPhase'],'planned');self.assertEqual(result[0]['url'],'https://www.spacex.com/launches/ng25')
 def test_invalid_xml_and_script_content(self):
  with self.assertRaises(Exception):p.extract('<rss>broken','feed')
  self.assertEqual(p.extract('<a href="/news/a">Actual title<script>ignore me</script></a>','html')[0]['title'],'Actual title')
if __name__=='__main__':unittest.main()
