import { module, test } from 'qunit'
import { title } from 'docs-app/titles'

module('Unit | title', function () {
  test('names read in title case, as in the sibling guides', function (assert) {
    assert.strictEqual(title('getting-started'), 'Getting Started')
    assert.strictEqual(title('browser-client'), 'Browser Client')
    assert.strictEqual(title('audit-log.md'), 'Audit Log')
  })

  test('some names keep their own spelling', function (assert) {
    assert.strictEqual(title('next.md'), 'Next.js')
    assert.strictEqual(title('nestjs'), 'NestJS')
    assert.strictEqual(title('openfeature'), 'OpenFeature')
    assert.strictEqual(title('admin-api'), 'Admin API')
  })

  test("a section's index page is its overview", function (assert) {
    assert.strictEqual(title('index.md'), 'Overview')
  })
})
