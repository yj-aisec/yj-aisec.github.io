# 공개 지식 사이트

승인된 공개 노트와 첨부파일만 포함하는 Quartz 5 사이트다. 원본 개인 저장소·자격증명·동기화 상태·백업은 이 저장소에 포함하지 않는다.

Node 22.23.4에서 npm ci, npm run install-plugins를 실행한다. node scripts/verify-public.mjs로 공개 파일을 검사한 뒤 npx quartz build --serve로 미리본다. main 변경은 공식 GitHub Pages Actions로 배포된다.

상위 메뉴는 Learning, Research, Paper Reviews, Notes, About이다. 사이트 이름을 누르면 홈으로 돌아간다. 현재 하위 섹션은 만들지 않는다. 원본 Vault 폴더는 보존하고, 공개 글은 category와 type에 따라 메뉴별로 모아 보여준다. 한국어와 영어 노트를 지원한다. 검색·백링크·그래프·수식·코드·Mermaid는 Quartz 공식 구성으로 렌더링한다.

publish-manifest.json은 공개 파일과 승인 해시만 담는다. content와 manifest는 함께 변경한다. 공개 취소 후에도 과거 Git 이력과 외부 사본은 남을 수 있다.
