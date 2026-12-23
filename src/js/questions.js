/* 面试题生成：岗位需求 + 简历要点 → 5~10 题 */
(function (global) {
  'use strict';

  var DIMS = ['求职动机', '专业能力', '项目经历', '问题解决', '协作沟通', '稳定性与规划'];

  var HINTS = {
    '求职动机': '建议 1~2 分钟，说明真实动机与你最匹配的一点。',
    '专业能力': '建议结合一个具体案例，说清用了什么方法、你的判断依据。',
    '项目经历': '建议按「背景—你的职责—难点—结果」讲清一件事，尽量给出数据。',
    '问题解决': '建议先说判断顺序，再说具体动作，最后说结果与复盘。',
    '协作沟通': '建议描述一次真实的意见分歧，说明你如何推动达成一致。',
    '稳定性与规划': '建议如实说明，不必迎合，重点是逻辑自洽。'
  };

  function uniq(arr) { 
    var out = [];
    (arr || []).forEach(function (x) { if (x && out.indexOf(x) === -1) out.push(x); });
    return out;
  }

  function pick(list, i) { return list[i % list.length]; }

  function build(job, resume, count) {
    job = job || {};
    resume = resume || {};
    count = Math.max(5, Math.min(10, count || 8));

    var title = job.title || '该岗位';
    var jobSkills = uniq(job.skills && job.skills.length ? job.skills : Resume.extractSkills(job.jd || ''));
    var resSkills = uniq(resume.skills || []);
    var projs = uniq(resume.projects || []);
    var overlap = jobSkills.filter(function (s) { return resSkills.indexOf(s) !== -1; });
    var focusSkills = uniq(overlap.concat(jobSkills)).slice(0, 4);
    var s1 = focusSkills[0] || '核心业务能力';
    var s2 = focusSkills[1] || '数据分析';
    var s3 = focusSkills[2] || '流程改进';
    var p1 = projs[0] || '你最有代表性的一段经历';
    var p2 = projs[1] || '你参与度最高的一次协作';

    var pools = {
      '求职动机': [
        '请先用一到两分钟介绍自己，重点说明你为什么选择' + title + '这个岗位，以及你判断自己最匹配的一点是什么。',
        '你了解我们这个岗位日常要处理哪些工作吗？如果入职，你希望在前三个月先做出什么结果？',
        '如果同时有其他单位给你发了录用通知，你会根据哪些因素做选择？'
      ],
      '专业能力': [
        '岗位要求具备' + s1 + '相关经验。请举一个你实际用' + s1 + '解决问题的例子，说明当时的场景、你的具体做法和最终结果。',
        '在你熟悉的' + s2 + '领域里，遇到效果不达预期时你通常怎么定位原因？请结合一次真实经历说明排查过程。',
        '请说明你在' + s3 + '方面的方法论：哪些环节你会重点把控，为什么？'
      ],
      '项目经历': [
        '简历中提到「' + p1 + '」，请挑其中你主导或深度参与的部分，讲清背景、你的职责、遇到的难点以及最终结果。',
        '回顾「' + p2 + '」，如果让你重做一次，你会在哪个环节做出不同选择？为什么？',
        '你过去做得最成功的一个项目是什么？请说明它在多大程度上依赖你个人，以及你如何带动他人。'
      ],
      '问题解决': [
        '假设上线前三天发现方案存在明显性能或质量问题，业务方又要求按期交付，你会怎么处理？请说明判断顺序和具体动作。',
        '如果接手一项此前没有做过的任务，且时间只有两周，你会如何快速补齐信息并保证交付质量？',
        '讲一次你在资源不足（人少、时间紧、预算有限）的情况下完成目标的经历。'
      ],
      '协作沟通': [
        '描述一次你和同事或业务方意见不一致的经历：分歧点是什么，你如何推动达成一致，结果如何？',
        '如果需要你向不熟悉该专业的领导汇报一项复杂方案，你会怎么组织内容？请举例说明。',
        '当合作方没有按期交付、影响你的进度时，你通常怎么处理？'
      ],
      '稳定性与规划': [
        '你未来一到三年的职业规划是什么？' + title + '这个岗位在其中处于什么位置？',
        '如果入职后发现实际工作内容与预期有差距，你会怎么处理？',
        '你如何看待这个岗位中重复性、事务性的工作？举例说明你如何提升这类工作的效率。'
      ]
    };

    var order = ['求职动机', '专业能力', '项目经历', '问题解决', '协作沟通', '稳定性与规划',
      '专业能力', '项目经历', '问题解决', '稳定性与规划'];

    var used = {};
    var out = [];
    for (var i = 0; i < order.length && out.length < count; i++) {
      var dim = order[i];
      var idx = used[dim] || 0;
      used[dim] = idx + 1;
      var text = pick(pools[dim], idx);
      out.push({
        id: 'q_' + out.length + '_' + Math.random().toString(36).slice(2, 6),
        text: text,
        dim: dim,
        hint: HINTS[dim] || '建议结合具体案例作答。',
        focus: dim === '专业能力' ? focusSkills.slice(0, 2) : []
      });
    }
    return out;
  }

  function blankQuestion(index) {
    return {
      id: 'q_' + index + '_' + Math.random().toString(36).slice(2, 6),
      text: '',
      dim: '专业能力',
      hint: HINTS['专业能力'],
      focus: []
    };
  }

  function hintFor(dim) { return HINTS[dim] || '建议结合具体案例作答。'; }

  global.QuestionBank = { build: build, blankQuestion: blankQuestion, hintFor: hintFor, DIMS: DIMS, HINTS: HINTS };
})(window);
