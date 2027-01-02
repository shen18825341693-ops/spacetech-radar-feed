import unittest, importlib.util
from pathlib import Path
spec=importlib.util.spec_from_file_location('parser',Path(__file__).with_name('parse-source.py'))
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class RepairedSources(unittest.TestCase):
 def test_ispace_public_api(self):
  data=p.extract('{"code":200,"data":[{"id":75,"title":"火箭贮箱试验完成","create_time":"2026-09-18","status":1},{"id":74,"title":"隐藏文章","status":0}]}','ispace')
  self.assertEqual(data,[{'title':'火箭贮箱试验完成','url':'https://www.i-space.com.cn/news/75','publishedDate':'2026-09-18'}])
  with self.assertRaises(ValueError):p.extract('{"code":500,"data":[]}','ispace')
 def test_orienspace_dates_and_headline(self):
  h='<a href="https://mp.weixin.qq.com/s/abc"><div><div class="time">05/11/2026</div><p class="desc">引力一号成功发射任务完成</p></div></a>'
  self.assertEqual(p.extract(h,'orienspace'),[{'title':'引力一号成功发射任务完成','url':'https://mp.weixin.qq.com/s/abc','publishedDate':'2026-11-05'}])
  self.assertIsNone(p.iso_date('05/11/2026'))
 def test_no_date_is_invented(self):
  self.assertIsNone(p.extract('{"code":200,"data":[{"id":1,"title":"试验完成","status":1}]}','ispace')[0]['publishedDate'])
 def test_northrop_public_cms(self):
  import json
  row={'url':'/artemis/booster-ships','fields':{'Headline':{'value':'Artemis rocket booster ships'},'Published Date':{'value':'2026-06-03T15:11:00Z'}}}
  h='<script id="__NEXT_DATA__" type="application/json">'+json.dumps({'cards':[row]})+'</script>'
  self.assertEqual(p.extract(h,'northrop'),[{'title':'Artemis rocket booster ships','url':'/artemis/booster-ships','publishedDate':'2026-06-03'}])
  with self.assertRaises(ValueError):p.extract('<html>Empty client page</html>','northrop')
 def test_skyroot_does_not_label_listing_date_as_original_publication(self):
  h='<a href="https://exolaunch.com/news_140"><time>2025-10-15</time><h3>Skyroot partnership announcement</h3></a>'
  self.assertIsNone(p.extract(h,'skyroot')[0]['publishedDate'])
 def test_cnsa_listing_excludes_summary_and_preserves_publication_date(self):
  h='<a href="c10830860/content.html"><span class="news-title">99次！2026年我国航天发射次数再创新高</span><time>2026-12-29</time><p>正文摘要内容不应变成标题。</p></a>'
  self.assertEqual(p.extract(h,'cnsa'),[{'title':'99次！2026年我国航天发射次数再创新高','url':'c10830860/content.html','publishedDate':'2026-12-29'}])
  self.assertIsNone(p.extract('<a href="c123/content.html">2026年我国航天年报</a>','cnsa')[0]['publishedDate'])
if __name__=='__main__':unittest.main()
