from unittest import TestCase
from xml.etree.ElementTree import fromstring
from evidence import from_entry

class EvidenceTest(TestCase):
    def test_bounded_evidence_and_conservative_media(self):
        fields = {element.tag: element for element in fromstring("""
          <item><description>NASA awarded a contract for lunar transportation research.
          An incomplete sentence...</description><encoded><![CDATA[
          <img src="https://example.org/image.jpg" alt="Artist's concept of a spacecraft">
          <img src="javascript:invalid" alt="Invalid">
          <img src="https://example.org/thumbnail.jpg" alt="Spacecraft">
          ]]></encoded></item>""")}
        result = from_entry(fields, 'https://example.org/article')
        self.assertEqual(len(result['facts']), 1)
        self.assertIn('官方 RSS 摘要', result['facts'][0]['locator'])
        self.assertEqual([asset['kind'] for asset in result['assets']], ['render', 'unclassified'])
        self.assertTrue(all(asset['rights'] == 'needs_review' for asset in result['assets']))

    def test_missing_fields_stay_missing(self):
        self.assertEqual(from_entry({}, 'https://example.org/article'), {'facts': [], 'assets': []})

    def test_truncated_and_incomplete_text_is_not_emitted(self):
        for text in ['NASA announced a major new space flight...', 'NASA announced a major new space flight…',
                     'NASA announced a major new space flight', 'A' * 1999 + '. Extra context']:
            fields = {'description': fromstring('<description>' + text + '</description>')}
            self.assertEqual(from_entry(fields, 'https://example.org/article')['facts'], [])

    def test_image_label_over_180_is_excluded_without_truncation(self):
        label = "A" * 180
        fields = {'encoded': fromstring(
            '<encoded><![CDATA['
            f'<img src="/at-limit.jpg" alt="{label}">'
            f'<img src="/over-limit.jpg" alt="{label}B">'
            ']]></encoded>'
        )}
        assets = from_entry(fields, 'https://example.org/article')['assets']
        self.assertEqual([(asset['url'], asset['label']) for asset in assets],
                         [('https://example.org/at-limit.jpg', label)])
