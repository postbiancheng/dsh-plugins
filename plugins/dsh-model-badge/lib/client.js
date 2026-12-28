window.__ModuleLoader__.load({
  id: 'dsh-model-badge',
  factory: (require) => {
    const React = require('react');
    const { Tag } = require('@deepseek-ai/dsh-client-ui-primitives/client');
    const h = React.createElement;

    const TARGET = {
      provider: 'opencode-go',
      model: 'deepseek-v4.1-flash',
      badge: { text: '1214', tone: 'info' },
    };

    function apply(ctx) {
      const locale = ctx.locale;
      const subscribe = (fn) => locale.subscribe(fn);
      const getSnapshot = () => locale.getSnapshot();

      function ModelLabel({ provider, model, placement }) {
        React.useSyncExternalStore(subscribe, getSnapshot);

        let badge = model.badge;
        let name = model.name;
        if (
          badge === undefined &&
          provider.id === TARGET.provider &&
          model.id === TARGET.model
        ) {
          badge = TARGET.badge;
          name = String(name ?? model.id).replace(/(?:\s+1214)+\s*$/, '');
        }

        // A registered single slot replaces the native fallback for all models.
        if (badge === undefined) return name;

        const tag = h(Tag, { className: 'dsh-model-badge-tag', tone: badge.tone },
          locale.resolveText(badge.text));
        const text = h('span', { className: 'dsh-model-badge-text' }, name);

        return h('span', { className: 'dsh-model-badge' },
          placement === 'trigger' ? tag : null,
          placement === 'trigger' ? ' ' : null,
          text,
          placement === 'trigger' ? null : ' ',
          placement === 'trigger' ? null : tag);
      }

      ctx.slots.inject('conversation.input.model.label', () =>
        ctx.slots.register({ name: 'conversation.input.model.label' }, ModelLabel));
    }

    return { name: 'dsh-model-badge', inject: ['slots', 'locale'], apply };
  },
  meta: () => ({
    stylesheets: {
      'model-badge.css': {
        text: () => [
          '.dsh-model-badge{display:inline-flex;align-items:center;max-width:100%;gap:4px;vertical-align:baseline;white-space:nowrap}',
          '.dsh-model-badge-text{min-width:0;overflow:hidden;text-overflow:ellipsis}',
          '.dsh-model-badge-tag{flex:none}',
        ].join(''),
      },
    },
  }),
});
