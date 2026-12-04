// One user of the live demo: the shared note, the presence, the status, the offline switch, the
// comments and the inbox button. Everything comes from the client of the pane (`@pane`), not
// from the `dovetail` service, because the page has two clients.
import Component from '@glimmer/component'
import { tracked } from '@glimmer/tracking'
import { on } from '@ember/modifier'
import { Button, Input, Label, Switch } from '@ember-joinery/ember'
import { AvatarStack, ConnectionBadge, LiveCursors, SyncStatus, Typing } from '@dovetail-ts/ember'
import { Editor } from '@dovetail-ts/ember/editor'
import { InboxButton } from '@dovetail-ts/notifications'
import type { DemoPane } from './model.ts'

export interface PaneSignature {
  Args: { pane: DemoPane }
  Element: HTMLElement
}

export default class Pane extends Component<PaneSignature> {
  @tracked draft = ''

  get id(): string {
    return `demo-${this.args.pane.user.id}`
  }

  get offline(): boolean {
    return !this.args.pane.online
  }

  setDraft = (value: string) => (this.draft = value)

  setOffline = (offline: boolean) => this.args.pane.setOnline(!offline)

  submit = (event: SubmitEvent) => {
    event.preventDefault()
    const body = this.draft
    this.draft = ''
    void this.args.pane.comment(body)
  }

  <template>
    <section class="demo-pane" aria-labelledby="{{this.id}}-title" ...attributes>
      <header class="demo-pane-head">
        <h2 id="{{this.id}}-title" class="demo-pane-title">{{@pane.user.name}}</h2>
        <ConnectionBadge @state={{@pane.status}} @queued={{@pane.queued}} />
        <InboxButton @inbox={{@pane.inbox}} />
      </header>

      <div class="demo-pane-bar">
        <div class="demo-switch">
          <Switch
            id="{{this.id}}-offline"
            @checked={{this.offline}}
            @onCheckedChange={{this.setOffline}}
            data-test-demo-offline
          />
          <Label for="{{this.id}}-offline">Offline</Label>
        </div>
        <SyncStatus @status={{@pane.status}} @queued={{@pane.queued}} />
        <AvatarStack @presence={{@pane.presence}} @max={{4}} />
      </div>

      <LiveCursors @presence={{@pane.presence}} class="demo-board">
        <Editor
          @doc={{@pane.doc}}
          @user={{@pane.user}}
          @label="{{@pane.user.name}}'s note"
          {{on "keydown" @pane.typing}}
        />
        <Typing @presence={{@pane.presence}} />
      </LiveCursors>

      <form class="demo-comment" {{on "submit" this.submit}}>
        <Input
          @value={{this.draft}}
          @onValueChange={{this.setDraft}}
          aria-label="Comment as {{@pane.user.name}}"
          placeholder="Add a comment"
          maxlength="280"
          data-test-demo-comment-input
        />
        <Button type="submit" @variant="secondary" data-test-demo-comment-submit>Comment</Button>
      </form>

      {{#if @pane.comments.length}}
        <ul class="demo-comments" aria-label="Comments">
          {{#each @pane.comments key="id" as |comment|}}
            <li><strong>{{comment.author}}</strong> {{comment.body}}</li>
          {{/each}}
        </ul>
      {{/if}}
    </section>
  </template>
}
